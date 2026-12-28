"""Filters for noisy sensors: low-pass, median (removes spikes) and complementary (gyro plus accelerometer angle).

Use: f = LowPass(cutoff_hz); y = f.update(x, dt); m = Median(5); y = m.update(x)
Use: c = Complementary(time_s=0.5); angle = c.update(gyro_rate, accel_angle, dt)
Words: filter, noise, noisy, smooth, low-pass, low pass, median, spike, imu, gyro, accelerometer, sensor, tilt
"""
import math
from collections import deque


class LowPass:
    def __init__(self, cutoff_hz):
        self.tau, self.value = 1 / (2 * math.pi * cutoff_hz), None

    def update(self, x, dt):
        self.value = x if self.value is None else self.value + (x - self.value) * (1 - math.exp(-dt / self.tau))
        return self.value


class Median:
    def __init__(self, size=5):
        self.last = deque(maxlen=size)

    def update(self, x):
        self.last.append(x)
        s = sorted(self.last)
        n = len(s)
        return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2


class Complementary:
    """Follows the gyro quickly and the accelerometer slowly. Any one angle unit."""

    def __init__(self, time_s=0.5):
        self.time, self.angle = time_s, None

    def update(self, rate, accel_angle, dt):
        if self.angle is None:
            self.angle = accel_angle
        keep = self.time / (self.time + dt)
        self.angle = keep * (self.angle + rate * dt) + (1 - keep) * accel_angle
        return self.angle
