"""Writes measurements to a CSV file as they come, with the time, so a crash or power cut loses at most one line.

Use: with Log("run.csv", ["volts", "amps"]) as log: log.row(volts=24.1, amps=3.2)   (a file that exists is never overwritten)
Use: rows = read("run.csv")   (list of dicts, numbers as floats)
Words: log, logger, logging, telemetry, csv, record, data collection, measurements, test data
"""
import csv
import os
import time


class Log:
    def __init__(self, path, fields, clock=time.time):
        base, end = os.path.splitext(path)
        n = 1
        while os.path.exists(path):
            n += 1
            path = f"{base}-{n}{end}"
        self.path, self.fields, self.clock = path, ["time", *fields], clock
        self.file = open(path, "w", newline="", encoding="utf-8")
        self.out = csv.DictWriter(self.file, self.fields)
        self.out.writeheader()

    def row(self, **values):
        self.out.writerow({"time": f"{self.clock():.3f}", **values})  # a name that is not a field is an error
        self.file.flush()

    def close(self):
        self.file.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return text


def read(path):
    with open(path, newline="", encoding="utf-8") as f:
        return [{k: number(v) for k, v in row.items()} for row in csv.DictReader(f)]
