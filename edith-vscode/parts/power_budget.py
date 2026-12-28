"""Battery run time, voltage drop in wires, wire size and fuse size.

Use: hours = run_time(amp_hours, volts, watts, usable=0.8); volts = wire_drop(amps, metres_one_way, awg)
Use: awg = wire_for(amps, metres_one_way, volts, max_drop=0.03); amps = fuse_for(load_amps)
Words: power budget, battery life, run time, runtime, battery size, wire gauge, awg, voltage drop, fuse, power distribution, current draw, power system
"""
FUSES = [1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 125, 150, 175, 200, 225, 250, 300]


def run_time(amp_hours, volts, watts, usable=0.8, efficiency=0.9):
    """Hours. watts is the average load, or a list of loads. efficiency covers the converters."""
    load = sum(watts) if hasattr(watts, "__iter__") else watts
    return amp_hours * volts * usable * efficiency / load


def ohms_per_metre(awg):
    """Copper at 20 C. About 20 % more at 70 C."""
    diameter_mm = 0.127 * 92 ** ((36 - awg) / 39)
    return 1.724e-8 / (3.141592653589793 * (diameter_mm / 2000) ** 2)


def wire_drop(amps, metres, awg):
    """Volts lost there and back."""
    return amps * 2 * metres * ohms_per_metre(awg)


def wire_for(amps, metres, volts, max_drop=0.03):
    """The thinnest even AWG size that keeps the drop low. Check the wire's own current rating too: this looks at the drop only."""
    for awg in range(30, -1, -2):
        if wire_drop(amps, metres, awg) <= volts * max_drop:
            return awg
    return None


def fuse_for(amps, margin=1.25):
    """The next common size. The wire must be rated for at least this fuse."""
    return next((f for f in FUSES if f >= amps * margin - 1e-9), None)
