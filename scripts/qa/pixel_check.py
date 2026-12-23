"""Sample pixels from the screenshots to confirm each theme really paints
the intended palette (no reliance on a vision model)."""

import os
import struct
import zlib

DIR = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "projects-proof"
)


def read_png(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    pos = 8
    idat = b""
    w = h = bit = color = None
    while pos < len(data):
        ln = struct.unpack(">I", data[pos : pos + 4])[0]
        typ = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + ln]
        if typ == b"IHDR":
            w, h, bit, color = struct.unpack(">IIBB", chunk[:10])
        elif typ == b"IDAT":
            idat += chunk
        elif typ == b"IEND":
            break
        pos += 12 + ln
    raw = zlib.decompress(idat)
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color]
    stride = w * channels
    out = []
    prev = bytearray(stride)
    i = 0
    for _ in range(h):
        f = raw[i]
        i += 1
        line = bytearray(raw[i : i + stride])
        i += stride
        if f == 1:
            for x in range(channels, stride):
                line[x] = (line[x] + line[x - channels]) & 0xFF
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 0xFF
        elif f == 3:
            for x in range(stride):
                a = line[x - channels] if x >= channels else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 0xFF
        elif f == 4:
            for x in range(stride):
                a = line[x - channels] if x >= channels else 0
                b = prev[x]
                c = prev[x - channels] if x >= channels else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 0xFF
        out.append(bytes(line))
        prev = line
    return w, h, channels, out


def px(rows, channels, x, y):
    r = rows[y]
    return tuple(r[x * channels : x * channels + 3])


SAMPLES = {
    "ui-home-light.png": [
        ("page background", 20, 400),
        ("header area", 700, 20),
    ],
    "ui-home-dark.png": [
        ("page background", 20, 400),
        ("header area", 700, 20),
    ],
}

for name, points in SAMPLES.items():
    path = os.path.join(DIR, name)
    if not os.path.exists(path):
        print("missing", name)
        continue
    w, h, ch, rows = read_png(path)
    print(f"{name}  {w}x{h}")
    for label, x, y in points:
        if x < w and y < h:
            r, g, b = px(rows, ch, x, y)
            print(f"   {label:16s} ({x},{y}) rgb({r},{g},{b})  #{r:02x}{g:02x}{b:02x}")