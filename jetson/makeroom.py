# Lets the Jetson forget its leftover copies of Edith's files, so the graphics chip gets truly empty memory. The files themselves are only opened for reading.
import glob, os
for f in glob.glob(os.path.expanduser("~/edith/model/*.gguf")) + glob.glob(os.path.expanduser("~/edith/build/bin/*.so*")):
    try:
        fd = os.open(f, os.O_RDONLY); os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED); os.close(fd)
    except OSError as e: print(f, e)
m = {l.split(":")[0]: int(l.split()[1]) // 1024 for l in open("/proc/meminfo")}
print("truly empty memory: %d MB, available: %d MB" % (m["MemFree"], m["MemAvailable"]))
