"""Skid steer (tank) drive: joystick or speed command to left and right wheels, and position from wheel travel.

Use: left, right = wheel_speeds(forward_mps, turn_radps, track_m, limit_mps); left, right = mix(throttle, turn)   (-1 to 1)
Use: odo = Odometry(track_m); x, y, heading = odo.update(left_m, right_m)   (distance since last time; heading in radians)
Words: skid steer, tank drive, differential drive, drive train, rover drive, wheel speeds, joystick, odometry, teleop, drive
"""
import math


def wheel_speeds(forward, turn, track, limit=None):
    """Left and right speed in m/s. Turning left is positive. Over the limit both are scaled, so the curve stays the same."""
    left, right = forward - turn * track / 2, forward + turn * track / 2
    biggest = max(abs(left), abs(right))
    if limit and biggest > limit:
        left, right = left * limit / biggest, right * limit / biggest
    return left, right


def mix(throttle, turn, deadband=0.05):
    """Joystick (-1 to 1) to left and right (-1 to 1). Turning left is positive."""
    throttle, turn = (0.0 if abs(v) < deadband else max(-1.0, min(1.0, v)) for v in (throttle, turn))
    return wheel_speeds(throttle, turn, 2.0, 1.0)


class Odometry:
    def __init__(self, track, x=0.0, y=0.0, heading=0.0):
        self.track, self.x, self.y, self.heading = track, x, y, heading

    def update(self, left, right):
        turn, ahead = (right - left) / self.track, (left + right) / 2
        # Exact for a constant curve; the chord is a little shorter than the arc.
        chord = ahead if abs(turn) < 1e-9 else ahead * math.sin(turn / 2) / (turn / 2)
        self.x += chord * math.cos(self.heading + turn / 2)
        self.y += chord * math.sin(self.heading + turn / 2)
        self.heading = math.remainder(self.heading + turn, 2 * math.pi)
        return self.x, self.y, self.heading
