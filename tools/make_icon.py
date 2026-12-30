"""CardMe logo: the cheerful bag, white on an orange gradient. Drawn 4x larger, then reduced."""
import pathlib
from PIL import Image, ImageDraw
OUT = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'icons'
N = 2048
k = N / 100
A, B = (240, 128, 52), (209, 88, 6)
im = Image.new('RGB', (64, 64))
for y in range(64):
    for x in range(64):
        t = (x + y) / 126
        im.putpixel((x, y), tuple(round(a + (b - a) * t) for a, b in zip(A, B)))
im = im.resize((N, N), Image.BICUBIC)
d = ImageDraw.Draw(im)
W, O = (255, 255, 255), (224, 98, 12)


def dot(x, y, r, c):
    d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=c)


# handle
d.arc([(34 - 3) * k, (17 - 3) * k, (66 + 3) * k, (49 + 3) * k], 180, 360, fill=W, width=round(6 * k))
for x in (34, 66):
    d.rectangle([(x - 3) * k, 33 * k, (x + 3) * k, 42 * k], fill=W)
# body: rounded trapezoid
pts = [(27.5, 40.5), (72.5, 40.5), (77, 78.5), (23, 78.5)]
R = 4.6
d.polygon([(x * k, y * k) for x, y in pts], fill=W)
for i, (x, y) in enumerate(pts):
    dot(x, y, R, W)
    x2, y2 = pts[(i + 1) % 4]
    d.line([x * k, y * k, x2 * k, y2 * k], fill=W, width=round(2 * R * k))
# face
dot(40, 54, 4.2, O)
dot(60, 54, 4.2, O)
d.arc([(38 - 2.5) * k, (54 - 2.5) * k, (62 + 2.5) * k, (74 + 2.5) * k], 0, 180, fill=O, width=round(5 * k))
dot(38, 64, 2.5, O)
dot(62, 64, 2.5, O)
OUT.mkdir(parents=True, exist_ok=True)
for name, s in (('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)):
    im.resize((s, s), Image.LANCZOS).save(OUT / f'{name}.png', optimize=True)
