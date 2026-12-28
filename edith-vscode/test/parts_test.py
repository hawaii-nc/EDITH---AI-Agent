"""Checks every ready-made part against answers worked out another way. No model. Usage: python parts_test.py"""
import glob, heapq, math, os, random, sys, tempfile
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "parts"))
import arm_ik, beam, drive_sizing, filters, gps_math, grid_path, power_budget, serial_link, skid_steer, telemetry_log
from pid import PID
from ramp import Ramp
from watchdog import Watchdog

near = lambda a, b, tol=1e-6: abs(a - b) <= tol * max(1, abs(b))


def test_pid():
    speed, pid = 0.0, PID(0.8, 2.0, 0.01, limit=1)
    for _ in range(2000):
        speed += (pid.update(0.6, speed, 0.01) - speed) * 0.01 / 0.3
    assert near(speed, 0.6, 1e-3)
    pid = PID(1, 1, 0, limit=1)
    for _ in range(1000): pid.update(100, 0, 0.1)      # stuck for a long time
    assert pid.integral <= 1 and pid.update(-1, 0, 0.1) < 0.5
    for _ in range(30): out = pid.update(-1, 0, 0.1)
    assert out == -1                                    # it recovers quickly
    a = PID(0, 0, 1, 10); a.update(0, 5, 0.1); assert a.update(9, 5, 0.1) == 0  # no kick
    b = PID(-1, -1, 0, 1)                               # a reversed motor
    for _ in range(500): b.update(100, 0, 0.1)
    for _ in range(30): out = b.update(-1, 0, 0.1)
    assert out == 1


def test_ramp():
    r = Ramp(1, 2); assert near(r.update(1, 0.5), 0.5) and near(r.update(1, 9), 1)
    assert near(r.update(-1, 0.25), 0.5) and near(r.update(-1, 5), 0) and near(r.update(-1, 0.5), -0.5)


def test_skid_steer():
    assert skid_steer.wheel_speeds(1, 0, 0.8) == (1, 1)
    l, r = skid_steer.wheel_speeds(1, 2, 0.8, 1); assert near(r, 1) and near(l / r, 0.2 / 1.8)
    assert skid_steer.mix(1, 1) == (0, 1) and skid_steer.mix(0.01, 0) == (0, 0)
    o = skid_steer.Odometry(0.8)
    for _ in range(10): o.update(math.pi / 2 * 1.6 / 10, math.pi / 2 * 2.4 / 10)   # a quarter circle to the left, radius 2 m
    assert near(o.x, 2) and near(o.y, 2) and near(o.heading, math.pi / 2)


def brute(grid, s, g):
    cost, q = {s: 0}, [(0, s)]
    while q:
        d, (r, c) = heapq.heappop(q)
        if (r, c) == g: return d
        if d > cost[(r, c)]: continue
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                i, j = r + dr, c + dc
                if (dr or dc) and 0 <= i < len(grid) and 0 <= j < len(grid[0]) and not grid[i][j] and not (dr and dc and (grid[r][j] or grid[i][c])):
                    n = d + math.hypot(dr, dc)
                    if n < cost.get((i, j), 1e9): cost[(i, j)] = n; heapq.heappush(q, (n, (i, j)))


def test_grid_path():
    rnd, found, none = random.Random(4), 0, 0
    length = lambda p: sum(math.dist(a, b) for a, b in zip(p, p[1:]))
    for _ in range(400):
        h, w, keep = rnd.randint(2, 14), rnd.randint(2, 14), rnd.choice([0, 0, 1, 1.5])
        grid = [[rnd.random() < 0.28 for _ in range(w)] for _ in range(h)]
        s, g = (rnd.randrange(h), rnd.randrange(w)), (rnd.randrange(h), rnd.randrange(w))
        big = grid_path.grow(grid, keep)
        for r in range(h):
            for c in range(w):
                assert big[r][c] == any(grid[i][j] and math.dist((i, j), (r, c)) <= keep for i in range(h) for j in range(w))
        path = grid_path.plan(grid, s, g, keep)
        want = None if big[s[0]][s[1]] or big[g[0]][g[1]] else brute(big, s, g)
        if want is None: assert path is None; none += 1; continue
        found += 1
        assert path[0] == s and path[-1] == g and near(length(path), want, 1e-9)
        short = grid_path.straighten(grid, path, keep)
        assert short[0] == s and short[-1] == g and length(short) <= length(path) + 1e-9
        for (r, c), (r1, c1) in zip(short, short[1:]):  # walk every straight piece in small steps
            for k in range(301):
                y, x = r + (r1 - r) * k / 300, c + (c1 - c) * k / 300
                assert not big[round(y)][round(x)]
    assert found > 80 and none > 40


def test_gps_math():
    assert near(gps_math.distance(0, 0, 0, 1), math.radians(1) * gps_math.EARTH)
    assert near(gps_math.bearing(0, 0, 0, 1), 90) and near(gps_math.bearing(10, 5, 9, 5), 180)
    e, n = gps_math.to_metres(38.41, -110.79, 38.40, -110.80)
    assert near(math.hypot(e, n), gps_math.distance(38.40, -110.80, 38.41, -110.79), 2e-3)
    assert all(near(a, b, 1e-9) for a, b in zip(gps_math.to_gps(e, n, 38.40, -110.80), (38.41, -110.79)))
    assert gps_math.turn(350, 10) == 20 and gps_math.turn(10, 350) == -20


def test_arm_ik():
    rnd = random.Random(1)
    for _ in range(500):
        a, r, up = rnd.uniform(-3, 3), rnd.uniform(0.11, 0.89), rnd.random() < 0.5
        x, y = r * math.cos(a), r * math.sin(a)
        s, e = arm_ik.solve(x, y, 0.5, 0.4, up)
        assert math.dist(arm_ik.tip(s, e, 0.5, 0.4), (x, y)) < 1e-9 and (e < 0) == up
    s, e = arm_ik.solve(0.6, 0, 0.5, 0.4, True); assert 0.5 * math.sin(s) > 0   # the elbow really is above
    assert arm_ik.solve(1, 0, 0.5, 0.4) is None and arm_ik.solve(0.05, 0, 0.5, 0.4) is None


def test_filters():
    f = filters.LowPass(1); f.update(0, 0.01)
    for _ in range(round(100 / (2 * math.pi))): y = f.update(1, 0.01)
    assert abs(y - (1 - math.exp(-1))) < 0.01
    m = filters.Median(3); assert [m.update(v) for v in (1, 99, 2, 3)] == [1, 50, 2, 3]
    c = filters.Complementary(0.5)
    for _ in range(1000): a = c.update(0.1, 10, 0.01)   # a gyro with an error of 0.1
    assert abs(a - 10.05) < 1e-3


def test_serial_link():
    assert serial_link.crc16(b"123456789") == 0x29B1
    rnd, link, sent, got, stream = random.Random(2), serial_link.Reader(), [], [], b""
    for _ in range(200):
        msg = (rnd.randrange(256), bytes(rnd.choice([0xA5, rnd.randrange(256)]) for _ in range(rnd.choice([0, 1, 8, 255])))); sent.append(msg); stream += serial_link.pack(*msg)
    while stream: n = rnd.randint(1, 40); got += link.feed(stream[:n]); stream = stream[n:]
    assert got == sent and link.bad == 0
    good = serial_link.pack(1, b"hello"); hurt = bytearray(good); hurt[4] ^= 1
    link = serial_link.Reader(); assert link.feed(b"\x00\x13" + bytes(hurt) + good) == [(1, b"hello")] and link.bad >= 1


def test_telemetry_log():
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "a.csv")
        for _ in range(2):
            with telemetry_log.Log(p, ["volts"], clock=lambda: 5) as log: log.row(volts=24.5)
        assert telemetry_log.read(p) == [{"time": 5, "volts": 24.5}] and os.path.exists(os.path.join(d, "a-2.csv"))


def test_watchdog():
    t = [0.0]; w = Watchdog(0.5, clock=lambda: t[0])
    assert w.guard(1) == 0; w.feed(); assert w.guard(1) == 1; t[0] = 0.6; assert w.guard(1) == 0
    w.feed(); w.stop(); w.feed(); assert w.guard(1) == 0; w.release(); assert w.guard(1) == 0; w.feed(); assert w.guard(1) == 1


def test_power_budget():
    assert near(power_budget.run_time(20, 25.9, [100, 107.2], efficiency=1), 2)
    for awg, table in ((10, 3.277), (12, 5.211), (18, 20.95), (24, 84.22)): assert near(power_budget.ohms_per_metre(awg) * 1000, table, 6e-3)  # printed tables, milliohms per metre
    a = power_budget.wire_for(20, 2, 24); assert power_budget.wire_drop(20, 2, a) <= 0.72 < power_budget.wire_drop(20, 2, a + 2)
    assert power_budget.fuse_for(20) == 25 and power_budget.fuse_for(8) == 10


def test_drive_sizing():
    s = drive_sizing.size(50, 30, 0.125, 1.5, 6, rolling=0, accel=0, margin=1)
    assert near(s["torque_nm"], 50 * 9.80665 * 0.5 * 0.125 / 6) and near(s["watts"] * 6, 50 * 9.80665 * 0.5 * 1.5)
    assert drive_sizing.output_torque(2, drive_sizing.gear_ratio(3000, 100)) == 48


def test_beam():
    i, c = beam.box_tube(25, 25, 2); assert near(i, (25 ** 4 - 21 ** 4) / 12)
    assert near(beam.pipe(20, 10)[0], beam.rod(20)[0]) and near(beam.box_tube(10, 20, 5)[0], beam.rectangle(10, 20)[0])
    r = beam.bend(100, 300, (i, c)); n, sag, dx = 20000, 0, 300 / 20000      # the same sag, added up in small pieces
    for k in range(n): x = (k + 0.5) * dx; sag += 100 * x * x / (68900 * i) * dx
    assert near(r["deflection_mm"], sag, 1e-6) and near(r["stress_mpa"], 30000 * 12.5 / i) and near(r["safety"], 276 / r["stress_mpa"])
    b = beam.bend(100, 300, (i, c), held="both ends"); assert near(r["deflection_mm"] / b["deflection_mm"], 16) and near(r["stress_mpa"] / b["stress_mpa"], 4)


names = {os.path.basename(p)[:-3] for p in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "parts", "*.py"))}
tests = {k[5:]: v for k, v in list(globals().items()) if k.startswith("test_")}
assert names == set(tests), f"every part needs a test: {names ^ set(tests)}"
bad = 0
for name, run in tests.items():
    try: run(); print("ok  ", name)
    except Exception as e: bad += 1; import traceback; print("FAIL", name, traceback.format_exc().splitlines()[-2:], e)
sys.exit(bad)