"""Safe messages over a serial or radio link: start byte, length, CRC-16, and finding the next good message after noise.

Use: data = pack(kind, payload)   (kind 0-255, payload up to 255 bytes); link = Reader(); for kind, payload in link.feed(received_bytes): ...
Words: serial, uart, rs485, telemetry, packet, protocol, crc, checksum, radio link, message format, comms, arduino
"""
START = 0xA5


def crc16(data, crc=0xFFFF):
    """CRC-16/CCITT-FALSE."""
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021 if crc & 0x8000 else crc << 1) & 0xFFFF
    return crc


def pack(kind, payload=b""):
    if len(payload) > 255:
        raise ValueError("payload is longer than 255 bytes")
    body = bytes([kind, len(payload)]) + bytes(payload)
    return bytes([START]) + body + crc16(body).to_bytes(2, "big")


class Reader:
    def __init__(self):
        self.buffer, self.bad = bytearray(), 0

    def feed(self, data):
        """Every complete, undamaged message so far. `bad` counts the damaged ones."""
        self.buffer += data
        found = []
        while True:
            at = self.buffer.find(START)
            if at < 0:
                self.buffer.clear()
                return found
            del self.buffer[:at]
            if len(self.buffer) < 3 or len(self.buffer) < self.buffer[2] + 5:
                return found
            end = self.buffer[2] + 3
            if crc16(self.buffer[1:end]) == int.from_bytes(self.buffer[end:end + 2], "big"):
                found.append((self.buffer[1], bytes(self.buffer[3:end])))
                del self.buffer[:end + 2]
            else:
                self.bad += 1
                del self.buffer[:1]  # that start byte was not a real one: look again from the next
