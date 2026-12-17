"""Draws the app icons (a basketball on a dark tile) into public/icons/.
Run: python3 scripts/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'public' / 'icons'
OUT.mkdir(parents=True, exist_ok=True)

def draw(size, padding_ratio):
    img = Image.new('RGB', (size, size), (30, 41, 59))  # slate-800
    d = ImageDraw.Draw(img)
    pad = int(size * padding_ratio)
    box = [pad, pad, size - pad, size - pad]
    line = max(2, size // 40)
    d.ellipse(box, fill=(234, 88, 12), outline=(17, 24, 39), width=line)  # orange ball
    c = size / 2
    r = (size - 2 * pad) / 2
    d.line([(c, pad), (c, size - pad)], fill=(17, 24, 39), width=line)
    d.line([(pad, c), (size - pad, c)], fill=(17, 24, 39), width=line)
    # the two curved seams
    d.arc([pad - r * 0.55, pad, pad + r * 0.95, size - pad], -60, 60, fill=(17, 24, 39), width=line)
    d.arc([size - pad - r * 0.95, pad, size - pad + r * 0.55, size - pad], 120, 240, fill=(17, 24, 39), width=line)
    return img

for size, name, pad in [(192, 'icon-192.png', 0.12), (512, 'icon-512.png', 0.12), (512, 'icon-maskable-512.png', 0.22), (180, 'apple-touch-icon.png', 0.14)]:
    draw(size, pad).save(OUT / name)
print('icons written to', OUT)
