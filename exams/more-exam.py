# Twelve more engineering and coding questions, marked by code. Same rules as rover-exam.py. Usage: more-exam.py [address]
import math, os, sys
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, '..', 'edith-vscode', 'test', 'rover-exam.py'), encoding='utf-8').read()
g = 9.81
E = [("bolt load", "An M8 bolt (stress area 36.6 mm^2) is tightened to 75 percent of its proof load. Proof strength 600 MPa, torque coefficient 0.2. Preload in kN and tightening torque in N m?", [0.75 * 600 * 36.6 / 1000, 0.2 * 0.75 * 600 * 36.6 * 0.008]),
 ("cantilever", "A solid aluminum rod (E = 69 GPa) of 12 mm diameter sticks out 300 mm from a wall with 50 N at its tip. Tip deflection in mm?", [50 * 0.3 ** 3 / (3 * 69e9 * math.pi * 0.012 ** 4 / 64) * 1000]),
 ("trace power", "A buck converter turns 24 V into 5 V at 6 A with 90 percent efficiency. Input current in A, and heat lost in W?", [30 / 0.9 / 24, 30 / 0.9 - 30]),
 ("encoder", "A wheel of 0.2 m diameter is driven through a 30:1 gearbox. An encoder with 500 lines on the motor shaft is read in quadrature (4 counts per line). Travel per count in micrometres?", [math.pi * 0.2 / (30 * 2000) * 1e6]),
 ("lead screw", "A lead screw with 5 mm lead lifts 400 N at 40 percent efficiency. Torque needed in N m?", [400 * 0.005 / (2 * math.pi * 0.4)]),
 ("skid steer", "A skid-steer rover drives at 0.8 m/s and turns left at 0.6 rad/s. The track is 0.9 m. Speed of the left and of the right wheels in m/s?", [0.8 - 0.27, 0.8 + 0.27]),
 ("battery time", "A 14.8 V 10 Ah pack may be used to 80 percent. The rover draws 45 W for driving and 15 W for electronics, all through a converter of 92 percent efficiency. Run time in minutes?", [14.8 * 10 * 0.8 * 0.92 / 60 * 60])]
P = [("PID", "Write only a Python class PID with __init__(self, kp, ki, kd, limit) and update(self, error, dt) returning the output clamped to plus or minus limit. The integral must not grow while the output is clamped and the error would push it further. The derivative is 0 on the first call. Code only.",
  "p=PID(2,0,0,10); assert p.update(3,.1)==6 and p.update(30,.1)==10 and p.update(-30,.1)==-10\np=PID(0,1,0,5)\nfor _ in range(1000): o=p.update(1,.1)\nassert abs(o-5)<.2,o\nfor _ in range(12): o=p.update(-1,.1)\nassert o<4.5,o\np=PID(0,0,1,100); assert p.update(5,.1)==0; assert abs(p.update(6,.1)-10)<1e-6"),
 ("CRC", "Write only a Python function crc16(data: bytes) -> int for CRC-16/CCITT-FALSE: polynomial 0x1021, start value 0xFFFF, no reflection, no final XOR. Code only.",
  "assert crc16(b'123456789')==0x29B1,hex(crc16(b'123456789'))\nassert crc16(b'')==0xFFFF"),
 ("NMEA", "Write only a Python function gga(line: str) that checks the checksum of an NMEA GGA sentence (XOR of all characters between $ and *, given as two hex digits after *) and returns (latitude, longitude) in signed decimal degrees, or None if the checksum is wrong or the line is not a GGA sentence. Code only.",
  "def mk(b):\n    c=0\n    for x in b: c^=ord(x)\n    return '$%s*%02X'%(b,c)\nr=gga(mk('GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,')); assert abs(r[0]-48.1173)<1e-4 and abs(r[1]-11.516667)<1e-4,r\nr=gga(mk('GNGGA,1,3824.000,S,11047.400,W,1,08,0.9,5,M,4,M,,')); assert abs(r[0]+38.4)<1e-6 and abs(r[1]+110.79)<1e-6,r\nassert gga('$GPGGA,1,3824.000,S,11047.400,W,1,08,0.9,5,M,4,M,,*00') is None\nassert gga(mk('GPRMC,1,A')) is None"),
 ("inverse kinematics", "Write only a Python function ik(x, y, l1, l2) for a planar two-link arm with its base at (0, 0). Return (shoulder, elbow) in radians, the elbow angle measured relative to link 1 and in the range 0 to pi. Return None if the point cannot be reached. Code only.",
  "import math\nfor x,y in ((.5,.2),(-.3,.4),(.1,-.6),(.75,0)):\n    a,b=ik(x,y,.4,.35); assert abs(.4*math.cos(a)+.35*math.cos(a+b)-x)<1e-6 and abs(.4*math.sin(a)+.35*math.sin(a+b)-y)<1e-6 and -1e-9<=b<=math.pi+1e-9,(x,y,a,b)\nassert ik(1,1,.4,.35) is None and ik(.01,0,.4,.35) is None"),
 ("log summary", "Write only a Python function worst(lines) for log lines such as 'motor 3: 12.5 A, 48 C'. Return a dict from motor number (int) to (highest current, highest temperature) as floats. Skip lines that do not have this form. Code only.",
  "r=worst(['motor 3: 12.5 A, 48 C','junk','motor 1: 2 A, 30 C','motor 3: 9.0 A, 51.5 C','','motor x: 1 A, 2 C']); assert {k:tuple(v) for k,v in r.items()}=={3:(12.5,51.5),1:(2.0,30.0)},r\nassert worst([])=={}")]
a, b = src.index('\nforce = '), src.index('\nright = 0;')
exec(compile(src[:a] + '\nE, P = E_, P_' + src[b:], 'exam', 'exec'), {'E_': E, 'P_': P, '__name__': '__main__'})
