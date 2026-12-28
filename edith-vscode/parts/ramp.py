"""Ramp that limits how fast a command may change, so motors and gears are not jerked.

Use: ramp = Ramp(up=2.0, down=4.0); out = ramp.update(target, dt)   (units per second; down is used when slowing toward 0)
Words: ramp, slew, acceleration limit, smooth start, soft start, jerk, motor control, drive, skid steer, joystick
"""


class Ramp:
    def __init__(self, up, down=None, start=0.0):
        self.up, self.down, self.value = abs(up), abs(down if down is not None else up), start

    def update(self, target, dt):
        # Changing direction always slows to a stop first.
        goal = 0.0 if self.value * target < 0 else target
        step = (self.down if abs(goal) < abs(self.value) else self.up) * dt
        self.value += max(-step, min(step, goal - self.value))
        return self.value
