"""Draws a loss run as a slightly crooked, noisy image, like a real office scan."""
import json, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

folder = Path(sys.argv[1])
d = json.loads((folder / "scan-source.json").read_text())
random.seed(7)
W, H = 1275, 1650
img = Image.new("L", (W, H), 246)
g = ImageDraw.Draw(img)
def font(size, bold=False):
    return ImageFont.truetype("courbd.ttf" if bold else "cour.ttf", size)
y = 120
g.text((110, y), f"{d['carrier'].upper()}  LOSS RUN", 30, font(34, True)); y += 60
g.text((110, y), f"INSURED: {d['insured']}", 40, font(24)); y += 36
g.text((110, y), f"VALUED AS OF: {d['valued']}", 40, font(24)); y += 70
g.text((110, y), "POLICY YEAR    PREMIUM", 30, font(24, True)); y += 36
for yr, p in d["premiums"]:
    g.text((110, y), f"{yr}           {p}", 40, font(24)); y += 32
y += 50
g.text((110, y), "CLAIMS", 30, font(24, True)); y += 40
for c in d["claims"]:
    g.text((110, y), f"{c[0]}  {c[1]}  {c[6].upper()}", 40, font(23, True)); y += 30
    g.text((150, y), c[2], 40, font(23)); y += 30
    g.text((150, y), f"Paid {c[3]}   Reserve {c[4]}   Incurred {c[5]}", 40, font(23)); y += 48
img = img.rotate(0.7, fillcolor=240, resample=Image.BICUBIC).filter(ImageFilter.GaussianBlur(0.7))
px = img.load()
for _ in range(9000):
    px[random.randrange(W), random.randrange(H)] = random.randrange(90, 200)
img.save(folder / "scan-source.png", optimize=True)
