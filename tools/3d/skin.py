# Warmer, darker skin for some people, and a dead version of every head and body.
# Run: python skin.py <tex-folder> <rocketbox-folder>
import sys, glob, os, numpy as np
from PIL import Image, ImageFilter
T, SRC = sys.argv[1], sys.argv[2]
DARK = {'f202': 0.72, 'f011': 0.8, 'm171': 0.6, 'cm001': 0.66, 'cf011': 0.78, 'm004': 0.62, 'm153': 0.64, 'f003': 0.72,
        'm012': 0.62, 'm152': 0.7, 'm007': 0.7, 'm009': 0.7, 'f009': 0.7, 'm162': 0.7, 'f152': 0.72, 'm006': 0.75, 'm017': 0.66, 'f013': 0.72}

def skin_mask(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(-1); mn = a.min(-1); sat = (mx - mn) / (mx + 1e-3)
    m = (r > g * 1.1) & (g > b * 1.08) & (sat > 0.2) & (sat < 0.62) & (mx > 0.3) & ((r - g) < 0.3)
    return Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(2))

def load(p): return np.asarray(Image.open(p).convert('RGB')).astype('float32') / 255

def save(a, base, sizes=((1024, ''), (512, '-s'))):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8'))
    for sz, suf in sizes: im.resize((sz, sz), Image.LANCZOS).save(f'{T}/{base}{suf}.webp', quality=80, method=6)

rng = np.random.default_rng(7)
def blood(n, size, s):
    m = Image.new('L', (size, size), 0)
    from PIL import ImageDraw
    d = ImageDraw.Draw(m)
    for _ in range(n):  # a splash: a dark smear, spatter round it, a few runs
        cx, cy = rng.integers(0, size), rng.integers(0, size)
        for _ in range(int(rng.integers(3, 7))):
            x, y = cx + rng.normal(0, 25 * s), cy + rng.normal(0, 18 * s); r = rng.uniform(8, 30) * s
            d.ellipse([x - r, y - r * rng.uniform(0.4, 1), x + r, y + r * rng.uniform(0.4, 1)], fill=int(rng.integers(90, 200)))
        for _ in range(int(rng.integers(15, 40))):
            x, y = cx + rng.normal(0, 60 * s), cy + rng.normal(0, 60 * s); r = rng.uniform(1, 4) * s
            d.ellipse([x - r, y - r, x + r, y + r], fill=230)
        for _ in range(int(rng.integers(0, 3))):
            x = cx + rng.normal(0, 15 * s); w = rng.uniform(1.5, 3.5) * s; d.rectangle([x - w, cy, x + w, cy + rng.uniform(30, 140) * s], fill=180)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(3 * s))).astype('float32')[..., None] / 255

for p in sorted(glob.glob(f'{T}/*_c.webp')):
    base = os.path.basename(p)[:-7]; key = base.split('_')[0]; part = base.split('_', 1)[1]
    if part not in ('head', 'body') or base.endswith('_z'): continue
    a = np.asarray(Image.open(glob.glob(f'{SRC}/Assets/Avatars/*/*/Textures/{key}_{part}_color.tga')[0]).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype('float32') / 255
    sm = np.asarray(skin_mask(a)).astype('float32')[..., None] / 255
    if key in DARK:  # deeper, warmer skin
        k = DARK[key]
        tint = a * np.array([k, k * 0.93, k * 0.86])
        a = a * (1 - sm) + tint * sm
        save(a, base + '_c')
    # dead: grey-green skin, dirt, blood
    lum = a.mean(-1, keepdims=True)
    dead = lum * np.array([0.78, 0.86, 0.74]) * 0.95
    z = a * (1 - sm) + dead * sm
    z = z * 0.75 + lum * 0.12  # dull the clothes
    size = a.shape[0]; s = size / 1024
    dirt = sum(np.asarray(Image.fromarray((rng.random((size // k, size // k)) * 255).astype('uint8')).resize((size, size), Image.BICUBIC)).astype('float32') / 255 / n for k, n in ((64, 2), (16, 3), (4, 6)))[..., None]
    z *= 0.7 + 0.45 * dirt
    bm = blood(9 if part == 'body' else 5, size, s)
    z = z * (1 - bm * 0.85) + np.array([0.32, 0.02, 0.02]) * bm * 0.85
    if part == 'head':  # dark rings round the eyes and mouth are in the middle band of the head map
        pass
    save(z, base + '_z')
    print(base)
