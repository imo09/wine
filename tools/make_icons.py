#!/usr/bin/env python3
"""Genera le icone PNG dell'app: sfondo vinaccia, sigla AIS chiara.
Usa Pillow se c'è (con un carattere serif), altrimenti disegna le lettere a tratti e scrive il PNG con zlib.
Uso: python3 tools/make_icons.py [--senza-pillow]"""
import os, struct, sys, zlib

BG, FG = (0x7A, 0x1F, 0x3D), (0xFA, 0xF8, 0xF5)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist", "icons")
# nome, lato, larghezza della sigla rispetto al lato (la maskable resta nella zona sicura)
ICONS = [("icon-192.png", 192, .70), ("icon-512.png", 512, .70),
         ("icon-maskable-512.png", 512, .54), ("apple-touch-icon.png", 180, .68)]
FONTS = ["DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "Georgia Bold.ttf", "georgiab.ttf"]


def with_pillow(path, side, width):
    from PIL import Image, ImageDraw, ImageFont
    font = None
    for name in FONTS:
        try:
            ImageFont.truetype(name, 100)
            font = name
            break
        except OSError:
            pass
    if not font:
        raise ImportError("nessun carattere serif")
    img = Image.new("RGB", (side, side), BG)
    d = ImageDraw.Draw(img)
    size = 10
    while True:
        l, t, r, b = d.textbbox((0, 0), "AIS", font=ImageFont.truetype(font, size + 1))
        if r - l > side * width:
            break
        size += 1
    f = ImageFont.truetype(font, size)
    l, t, r, b = d.textbbox((0, 0), "AIS", font=f)
    d.text(((side - (r - l)) / 2 - l, (side - (b - t)) / 2 - t), "AIS", font=f, fill=FG)
    img.save(path)


# lettere come segmenti in un riquadro largo 2.5 e alto 1
STROKES = [((0, 1), (.4, 0)), ((.4, 0), (.8, 1)), ((.15, .66), (.65, .66)), ((1.2, 0), (1.2, 1)),
           ((2.4, .08), (1.75, .08)), ((1.75, .08), (1.7, .48)), ((1.7, .48), (2.4, .52)),
           ((2.4, .52), (2.4, .92)), ((2.4, .92), (1.65, .92))]


def by_hand(path, side, width):
    unit = side * width / 2.5
    ox, oy, half, ss = (side - 2.4 * unit) / 2, (side - unit) / 2, unit * .085, 3
    segs = [(ox + a * unit, oy + b * unit, ox + c * unit, oy + d * unit) for (a, b), (c, d) in STROKES]

    def inside(x, y):
        for x1, y1, x2, y2 in segs:
            dx, dy = x2 - x1, y2 - y1
            k = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
            if (x - x1 - k * dx) ** 2 + (y - y1 - k * dy) ** 2 <= half * half:
                return True
        return False
    rows = bytearray()
    for y in range(side):
        rows.append(0)
        for x in range(side):
            c = 0
            if oy - half <= y + 1 and y <= oy + unit + half:
                c = sum(inside(x + (i + .5) / ss, y + (j + .5) / ss) for i in range(ss) for j in range(ss)) / (ss * ss)
            rows += bytes(round(b + (f - b) * c) for b, f in zip(BG, FG))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0))
                 + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b""))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, side, width in ICONS:
        path = os.path.normpath(os.path.join(OUT, name))
        try:
            if "--senza-pillow" in sys.argv:
                raise ImportError
            with_pillow(path, side, width)
        except ImportError:
            by_hand(path, side, width)
        print(path)
