"""PID controller with an output limit, no integral windup and no kick when the target jumps.

Use: pid = PID(kp, ki, kd, limit=1.0); out = pid.update(target, measured, dt); pid.reset()
Words: pid, control loop, closed loop, speed control, position control, heading hold, balance, motor control, thermostat, setpoint
"""


class PID:
    def __init__(self, kp, ki=0.0, kd=0.0, limit=1.0):
        self.kp, self.ki, self.kd, self.limit = kp, ki, kd, abs(limit)
        self.reset()

    def reset(self):
        self.integral = 0.0
        self.last = None

    def update(self, target, measured, dt):
        if dt <= 0:
            raise ValueError("dt must be more than 0 seconds")
        error = target - measured
        # The slope of the measurement, not of the error, so a new target gives no kick.
        slope = 0.0 if self.last is None else (measured - self.last) / dt
        self.last = measured
        wanted = self.integral + self.ki * error * dt
        raw = self.kp * error + wanted - self.kd * slope
        out = max(-self.limit, min(self.limit, raw))
        # Keep adding up only while the output is free, or when that brings it back.
        if raw == out or (raw > out) != (error * self.ki > 0):
            self.integral = max(-self.limit, min(self.limit, wanted))
        return out
