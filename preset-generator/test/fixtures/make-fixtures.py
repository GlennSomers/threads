"""Builds the test fixtures. Run from preset-generator/: python3 test/fixtures/make-fixtures.py
Synthetic images with known answers, plus a sample shoot: one reference and three selects.
Deterministic (fixed seeds), so the committed files can be rebuilt byte for byte."""
import math, random
from PIL import Image, ImageDraw, ImageFilter

F = "test/fixtures"

# Known-answer images for the measuring tests.
Image.new("RGB", (64, 48), (128, 128, 128)).save(f"{F}/grey-128.png")
ramp = Image.new("RGB", (256, 8))
for x in range(256):
    for y in range(8):
        ramp.putpixel((x, y), (x, x, x))
ramp.save(f"{F}/ramp.png")
Image.new("RGB", (64, 48), (200, 0, 0)).save(f"{F}/red.png")
half = Image.new("RGB", (64, 48), (0, 0, 0))
ImageDraw.Draw(half).rectangle([32, 0, 63, 47], fill=(255, 255, 255))
half.save(f"{F}/half-black-white.png")

# Sample shoot.
def scene(seed, w=900, h=600):
    rnd = random.Random(seed)
    im = Image.new("RGB", (w, h)); px = im.load()
    horizon = int(h * (0.5 + 0.06 * (seed % 3)))
    for y in range(h):
        for x in range(w):
            if y < horizon:
                t = y / horizon
                px[x, y] = (int(105 + 95 * t), int(150 + 75 * t), int(225 - 10 * t))
            else:
                t = (y - horizon) / (h - horizon); n = rnd.randint(-14, 14)
                px[x, y] = (int(70 + 45 * t + n), int(118 + 32 * t + n), int(48 + 18 * t + n))
    d = ImageDraw.Draw(im)
    cx = 180 + (seed * 170) % 520
    d.ellipse([cx, 190, cx + 160, 350], fill=(214, 160, 128))
    d.rectangle([cx - 25, 335, cx + 185, h], fill=(48, 62, 120) if seed % 2 else (150, 45, 50))
    d.ellipse([700 - seed * 60, 60, 780 - seed * 60, 140], fill=(250, 246, 230))
    return im.filter(ImageFilter.GaussianBlur(1.0))

def reference_look(im):
    """Bright, soft, matte, muted. Tone and saturation only, no colour cast."""
    px = im.load(); w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            r, g, b = [28 + 0.86 * c for c in (r, g, b)]
            m = (r + g + b) / 3
            px[x, y] = tuple(max(0, min(255, int(m + 0.72 * (c - m)))) for c in (r, g, b))
    return im

def straight_out_of_camera(im):
    """Darker and a touch punchier than the reference."""
    return im.point(lambda c: max(0, min(255, int(0.78 * (c - 128) * 1.12 + 128 * 0.78))))

def exif(model):
    e = Image.Exif()
    e[0x010F] = "FUJIFILM"; e[0x0110] = model
    return e

reference_look(scene(1)).save(f"{F}/sample/reference.jpg", quality=88, exif=exif("X100V"))
for i in range(3):
    straight_out_of_camera(scene(i + 2)).save(f"{F}/sample/select-{i + 1}.jpg", quality=88, exif=exif("X-T5"))
# Same scene, no camera data at all, like an edited export or a messaging-app copy.
straight_out_of_camera(scene(5)).save(f"{F}/sample/no-camera.jpg", quality=88)
# Same light, but nearly grey: much duller than the other selects, so the page flags it.
def mute(im, k=0.3):
    px = im.load(); w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]; m = (r + g + b) / 3
            px[x, y] = tuple(int(m + k * (c - m)) for c in (r, g, b))
    return im
mute(straight_out_of_camera(scene(6))).save(f"{F}/sample/dull.jpg", quality=88, exif=exif("X-T5"))
print("fixtures written")
