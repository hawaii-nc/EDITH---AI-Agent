"""Watchdog: everything stops if commands stop arriving, for example when the radio drops out. Also an emergency stop that stays on.

Use: dog = Watchdog(0.5); dog.feed() at every good command; out = dog.guard(value)   (0 when silent too long or stopped); dog.stop(); dog.release()
Words: watchdog, failsafe, fail-safe, e-stop, estop, emergency stop, timeout, heartbeat, lost link, safety, teleop, rover drive
"""
import time


class Watchdog:
    def __init__(self, timeout_s, clock=time.monotonic):
        self.timeout, self.clock, self.last, self.stopped = timeout_s, clock, None, False

    def feed(self):
        self.last = self.clock()

    @property
    def ok(self):
        return not self.stopped and self.last is not None and self.clock() - self.last <= self.timeout

    def guard(self, value, safe=0.0):
        return value if self.ok else safe

    def stop(self):
        self.stopped = True

    def release(self):
        """After an emergency stop a fresh command is needed before anything moves."""
        self.stopped, self.last = False, None
