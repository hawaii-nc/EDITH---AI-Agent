# Keeps the micro SD card awake while Edith runs: one tiny read every few milliseconds. Asleep, the card needs 0.16 s to answer.
# It only reads Edith's lookup table and never writes. Usage: keepawake.py <file on the card> <Edith's process number> [milliseconds]
import mmap, os, random, sys, time
path, pid, gap = sys.argv[1], int(sys.argv[2]), float(sys.argv[3] if len(sys.argv) > 3 else 20) / 1000
fd = os.open(path, os.O_RDONLY | os.O_DIRECT); n = os.path.getsize(path) // 4096; buf = mmap.mmap(-1, 4096); k = 0
while True:
    os.preadv(fd, [buf], random.randrange(n) * 4096); time.sleep(gap); k += 1
    if k % 50 == 0:
        try: os.kill(pid, 0)
        except OSError: break
