"""
bake_images.py - bakes the "degraded surveillance capture" look into photos.

Why this exists: Chrome will not let a page opened from a file (file://) read
image pixels in a canvas, so the site cannot degrade photos live. Instead we do
the heavy work once, here, with Pillow. The browser only adds light SVG/CSS
jitter on top of the finished files.

Run it from anywhere; paths are worked out from this file's location.

  python tools/bake_images.py
      Bake every photo in assets/img/raw/ whose name is a slot key
      (e.g. raw/tallman.jpg -> assets/img/tallman.webp), then rebuild the manifest.

  python tools/bake_images.py my_photo.jpg --as tallman [--preset silhouette]
      Bake one photo into one slot (optionally with a different preset).

  python tools/bake_images.py --textures
      Regenerate assets/img/grain.png and assets/img/fog.webp.

  python tools/bake_images.py --list
      Show every slot, its preset and which raw photos are present.

  Extra options:
      --out DIR   write into DIR instead of assets/img and leave the manifest
                  alone (handy for previewing a preset)
      --seed N    change the random seed (same seed = identical output)

Every run that writes into assets/img also rewrites assets/img/manifest.js,
which tells the site which images exist (index.html loads it as a plain script,
so it works from file:// where fetch() of local files is blocked).

Needs: Python 3.9+ and Pillow (pip install pillow).
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps, ImageStat

ROOT = Path(__file__).resolve().parent.parent
IMG_DIR = ROOT / 'assets' / 'img'
RAW_DIR = IMG_DIR / 'raw'
MANIFEST = IMG_DIR / 'manifest.js'

PHOTO_EXTS = {'.jpg', '.jpeg', '.png', '.webp'}
MAX_SIDE = 1600       # longest side of a baked photo, in px
QUALITY = 72          # WebP quality: low enough to add a little compression grime
DEFAULT_SEED = 314

# Shared palette (--black, --bile-500 and --bone in css/base.css).
BILE = ('#050605', '#c8f5c0', '#4a7c59')       # black, white, mid of the bile-green duotone
BONE = '#ddd8c8'

# slot key -> (preset, what photo to use). The key is the data-img name in index.html.
SLOTS = {
    'forest-far':  ('nightvision', 'distant treeline / dark forest'),
    'forest-near': ('silhouette',  'close tree trunks and branches against a bright sky'),
    'moon':        ('bloodmoon',   'full moon, square crop'),
    'tallman':     ('silhouette',  'tall thin figure in a dark suit, plain light background'),
    'bigfoot':     ('silhouette',  'large hairy figure / ape costume, plain light background'),
    'road':        ('trailcam',    'empty country road at night'),
    'mimic':       ('silhouette',  'thin figure or animal shape on all fours, light background'),
    'swamp':       ('nightvision', 'swamp or bog with reeds and dead trees'),
    'hut':         ('silhouette',  'old wooden hut or cabin against a pale sky'),
    'farm':        ('trailcam',    'barn or farmyard at night'),
    'fence':       ('silhouette',  'wooden fence posts against a pale sky'),
    'lake':        ('nightvision', 'dark lake with mist'),
    'abyss':       ('sonar',       'deep underwater, rocks or a shipwreck'),
    'kraken-eye':  ('abyssal',     'close-up of an octopus or squid eye'),
    'lab':         ('nightvision', 'old laboratory, hospital or basement'),
    'engraving':   ('engraving',   'old engraving / etching on paper'),
    'house':       ('visitor',     'suburban house at night, or a dim hallway'),
    'mannequin':   ('visitor',     'mannequin or statue face, staring at the camera'),
}

# Slots shown on a small floating .plane.entity (background-size: contain) in index.html.
# Cut-outs get trimmed to their visible pixels so empty margins don't shrink the figure;
# plain photos get their edges faded to transparent so no rectangle shows around them.
ENTITY = {'tallman', 'bigfoot', 'mimic', 'hut', 'kraken-eye', 'engraving', 'mannequin'}


# ---------------------------------------------------------------- small helpers

def lut(fn):
    """Lookup table for Image.point(): fn maps 0..1 -> 0..1."""
    return [max(0, min(255, round(255 * fn(v / 255)))) for v in range(256)]


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def gamma(g, value):
    """value > 1 lifts the shadows (night-vision gain), value < 1 sinks them."""
    return g.point(lut(lambda v: v ** (1 / value)))


def contrast(g, amount):
    """Stretch away from mid grey (the ends clip). amount 1 = unchanged, 2 = harsh."""
    return g.point(lut(lambda v: 0.5 + (v - 0.5) * amount))


def ramp(g, lo, hi):
    """0 below lo, 255 above hi, smooth in between (used to turn darkness into alpha)."""
    return g.point(lut(lambda v: smoothstep(lo / 255, hi / 255, v)))


def add_noise(g, rng, amount, chunk=1):
    """Additive sensor noise. chunk > 1 makes coarser grain, like a cheap sensor."""
    w, h = g.size
    nw, nh = max(1, w // chunk), max(1, h // chunk)
    noise = Image.frombytes('L', (nw, nh), rng.randbytes(nw * nh))
    if chunk > 1:
        noise = noise.resize((w, h), Image.Resampling.BILINEAR)
    # Centre the noise on 128 and shrink it, then add it (minus the 128 offset) to the photo.
    noise = noise.point(lambda v: round(128 + (v - 128) * amount))
    return ImageChops.add(g, noise, 1.0, -128)


def radial_mask(size, inner, outer, floor):
    """255 in the middle fading to floor*255 between radius inner and outer.
    Radius 1 = the middle of each edge, about 1.41 = the corners."""
    w, h = size
    sw, sh = 160, max(2, round(160 * h / w))   # build small, then scale up smoothly
    data = []
    for y in range(sh):
        ny = (y + 0.5) / sh * 2 - 1
        for x in range(sw):
            nx = (x + 0.5) / sw * 2 - 1
            r = math.hypot(nx, ny)
            data.append(round(255 * (1 - (1 - floor) * smoothstep(inner, outer, r))))
    mask = Image.new('L', (sw, sh))
    mask.putdata(data)
    return mask.resize(size, Image.Resampling.BICUBIC)


def vignette(g, strength):
    return ImageChops.multiply(g, radial_mask(g.size, 0.45, 1.45, 1 - strength))


def duotone(g, colours):
    black, white, mid = colours
    return ImageOps.colorize(g, black, white, mid=mid)


def alpha_image(colour_layer, alpha):
    out = colour_layer.convert('RGB')
    out.putalpha(alpha)
    return out


# ------------------------------------------------------------------- presets
# Each preset takes a greyscale, auto-contrasted photo plus a seeded Random
# and returns an RGB or RGBA image.

def nightvision(g, rng):
    g = gamma(g, 1.6)                               # image intensifier: shadows lifted
    g = g.filter(ImageFilter.GaussianBlur(0.7))     # cheap optics are soft
    g = add_noise(g, rng, 0.30, chunk=2)
    g = vignette(g, 0.75)
    return duotone(g, BILE)


def trailcam(g, rng):
    g = contrast(g, 1.5)
    g = add_noise(g, rng, 0.16)
    g = vignette(g, 0.55)
    # Infra-red night shots are grey with a faint violet cast.
    img = ImageOps.colorize(g, '#000000', '#f3effa', mid='#77727f')
    return stamp(img, 'CAM-03  2026-12-15  03:14:07  -2°C')


def stamp(img, text):
    """Burn a trail-camera info bar into the bottom of the frame."""
    w, h = img.size
    size = max(12, round(h / 32))
    try:
        font = ImageFont.load_default(size=size)    # Pillow 10.1+ with FreeType
    except (TypeError, OSError, ImportError):
        font = ImageFont.load_default()             # older Pillow: small bitmap font
    bar = round(size * 1.8)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, h - bar, w, h), fill='#000000')
    pos = (round(size * 0.6), h - bar // 2)
    try:
        draw.text(pos, text, font=font, fill='#e6e6e6', anchor='lm')
    except (UnicodeEncodeError, ValueError):
        # Bitmap fonts can't do the degree sign or anchors: plain ASCII, top-left.
        draw.text((pos[0], h - bar + 4), text.replace('°', ''), font=font, fill='#e6e6e6')
    return img


def sonar(g, rng):
    g = gamma(g, 0.8)                               # sink it: the deep is mostly black
    w, h = g.size
    small = g.resize((max(1, w // 2), max(1, h // 2)), Image.Resampling.LANCZOS)
    dots = small.convert('1', dither=Image.Dither.FLOYDSTEINBERG)   # chunky 1-bit dither
    dots = dots.convert('L').resize((w, h), Image.Resampling.NEAREST)
    return ImageOps.colorize(dots, '#000000', '#5dff8c')


def bloodmoon(g, rng):
    g = add_noise(g, rng, 0.10)
    return ImageOps.colorize(g, '#000000', '#ffb08a', mid='#8a0303')


def visitor(g, rng):
    g = ImageOps.autocontrast(g, cutoff=3)
    g = contrast(g, 1.9)
    w, h = g.size
    # 8% taller than life: wrong in a way that is hard to name.
    g = g.resize((w, round(h * 1.08)), Image.Resampling.BICUBIC)
    g = tape_damage(g, rng)
    g = add_noise(g, rng, 0.18)
    g = vignette(g, 0.65)
    return duotone(g, BILE)


def tape_damage(g, rng):
    """Shift a few thin horizontal bands sideways, like a worn VHS tape."""
    w, h = g.size
    for _ in range(rng.randint(3, 6)):
        bh = rng.randint(max(2, h // 300), max(4, h // 50))
        y = rng.randrange(0, max(1, h - bh))
        dx = rng.choice((-1, 1)) * rng.randint(max(2, w // 90), max(3, w // 16))
        band = ImageChops.offset(g.crop((0, y, w, y + bh)), dx, 0)
        if rng.random() < 0.5:
            band = band.point(lambda v: min(255, v + 45))   # bright tracking line
        g.paste(band, (0, y))
    return g


def halftone(g, rng):
    """Newspaper dots: dark areas get big dots, light areas small ones."""
    w, h = g.size
    cell = max(6, round(max(w, h) / 150))
    avg = g.filter(ImageFilter.BoxBlur(cell / 2))   # mean brightness around each dot
    ss = 2                                          # draw at 2x, shrink = smooth edges
    canvas = Image.new('L', (w * ss, h * ss), 255)
    draw = ImageDraw.Draw(canvas)
    for row in range(h // cell + 2):
        cy = row * cell + cell / 2
        shift = cell / 2 if row % 2 else 0          # staggered rows look like real print
        for col in range(-1, w // cell + 2):       # start at -1 so shifted rows reach the left edge
            cx = col * cell + cell / 2 + shift
            sample = (max(0, min(w - 1, int(cx))), min(h - 1, int(cy)))
            dark = 1 - avg.getpixel(sample) / 255
            r = cell * 0.6 * math.sqrt(dark)        # sqrt: dot AREA follows darkness
            if r < 0.4:
                continue
            draw.ellipse(((cx - r) * ss, (cy - r) * ss, (cx + r) * ss, (cy + r) * ss), fill=0)
    ink = canvas.resize((w, h), Image.Resampling.LANCZOS)
    return ImageOps.colorize(ink, '#0b0c0b', '#cfc6b0')


def silhouette(g, rng):
    """Dark subject on a light background -> near-black cut-out with transparency."""
    alpha = ramp(ImageOps.invert(g), 60, 170).filter(ImageFilter.GaussianBlur(0.6))
    # Keep a whisper of inner detail so the flashlight has something to find.
    body = ImageOps.colorize(g, '#020302', '#171d18')
    return alpha_image(body, alpha)


def engraving(g, rng):
    """Dark ink lines on paper -> bone-coloured lines on transparency."""
    alpha = ramp(ImageOps.invert(g), 40, 150)
    return alpha_image(Image.new('RGB', g.size, BONE), alpha)


def abyssal(g, rng):
    """Deep-sea teal that keeps the detail (for the kraken eye)."""
    g = add_noise(g, rng, 0.08)
    return ImageOps.colorize(g, '#000204', '#c6f2e6', mid='#1f6a66')


PRESETS = {
    'nightvision': nightvision,
    'trailcam': trailcam,
    'sonar': sonar,
    'bloodmoon': bloodmoon,
    'visitor': visitor,
    'halftone': halftone,
    'silhouette': silhouette,
    'engraving': engraving,
    'abyssal': abyssal,
}
ALPHA_PRESETS = {'silhouette', 'engraving'}   # transparent = light background in the photo


# --------------------------------------------------------------------- baking

def load_photo(path, preset):
    img = ImageOps.exif_transpose(Image.open(path))   # phone photos are often stored sideways
    if img.mode in ('RGBA', 'LA', 'P', 'PA'):
        # Flatten transparency: onto white for cut-out presets (white becomes see-through
        # again), onto black for the rest.
        img = img.convert('RGBA')
        bg = Image.new('RGBA', img.size, 'white' if preset in ALPHA_PRESETS else 'black')
        img = Image.alpha_composite(bg, img)
    img = img.convert('RGB')
    img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    return img


def trim(img, pad=0.03):
    """Crop an RGBA image to its visible pixels plus a small margin."""
    box = img.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
    if not box:
        return img
    m = round(pad * max(img.size))
    l, t, r, b = box
    return img.crop((max(0, l - m), max(0, t - m), min(img.width, r + m), min(img.height, b + m)))


def feather(img):
    """Fade an RGB image to transparent towards its edges (an oval), so it floats."""
    return alpha_image(img, radial_mask(img.size, 0.55, 1.0, 0.0))


def bake(path, key, preset, out_dir, seed):
    """Bake one photo into out_dir/<key>.webp. Returns True on success."""
    try:
        photo = load_photo(path, preset)
    except (OSError, ValueError) as err:     # unreadable / not an image
        print(f'  ! {path.name}: cannot open it as an image ({err.__class__.__name__})')
        return False
    # Seed per slot: rebaking the same photo gives the same file.
    rng = random.Random(f'{seed}:{key}')
    grey = ImageOps.autocontrast(ImageOps.grayscale(photo), cutoff=1)
    out = PRESETS[preset](grey, rng)
    if preset in ALPHA_PRESETS:
        coverage = ImageStat.Stat(out.getchannel('A')).mean[0] / 255
        if coverage > 0.85:
            print(f'  ! {key}: almost nothing became transparent. "{preset}" expects a dark '
                  'subject on a LIGHT, plain background.')
    if key in ENTITY:
        out = trim(out) if out.mode == 'RGBA' else feather(out)
    out.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)  # visitor grew 8% taller
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f'{key}.webp'
    out.save(dest, 'WEBP', quality=QUALITY, method=4)
    print(f'  {path.name} -> {dest.name}  [{preset}, {out.width}x{out.height}, {out.mode}]')
    return True


def raw_photos():
    """{stem: newest file} for every image in raw/, plus a list of unknown stems."""
    found, unknown = {}, []
    if not RAW_DIR.is_dir():
        return found, unknown
    for f in sorted(RAW_DIR.iterdir()):
        if not f.is_file() or f.suffix.lower() not in PHOTO_EXTS:
            continue
        key = f.stem.lower()
        if key not in SLOTS:
            unknown.append(f.name)
            continue
        if key in found:
            f = max(found[key], f, key=lambda p: p.stat().st_mtime)
            print(f'  ! two photos for "{key}": using the newer one, {f.name}')
        found[key] = f
    return found, unknown


def bake_all(out_dir, seed):
    found, unknown = raw_photos()
    if unknown:
        print('  ! skipped (name is not a slot): ' + ', '.join(unknown))
        print('    valid names: ' + ', '.join(SLOTS))
    if not found:
        print('  no slot photos found yet (see assets/img/raw/README.txt)')
    ok = True
    for key, path in found.items():
        ok = bake(path, key, SLOTS[key][0], out_dir, seed) and ok
    return ok


# ------------------------------------------------------------------- textures

def make_grain(out_dir, seed):
    """256x256 grey noise for the CRT overlay (css/crt.css). Mean 128 so the
    overlay blend leaves the average brightness alone."""
    rng = random.Random(f'{seed}:grain')
    n = 256
    tile = Image.frombytes('L', (n, n), rng.randbytes(n * n))
    # Blur a 3x3 copy and keep the middle: the blur wraps around, so the tile stays seamless.
    big = Image.new('L', (n * 3, n * 3))
    for i in range(3):
        for j in range(3):
            big.paste(tile, (i * n, j * n))
    tile = big.filter(ImageFilter.GaussianBlur(0.6)).crop((n, n, n * 2, n * 2))
    stat = ImageStat.Stat(tile)
    mean, std = stat.mean[0], stat.stddev[0] or 1
    tile = tile.point(lambda v: max(0, min(255, round(128 + (v - mean) * 42 / std))))
    out_dir.mkdir(parents=True, exist_ok=True)
    tile.save(out_dir / 'grain.png', optimize=True)
    print(f'  grain.png  [{n}x{n}, L]')


def make_fog(out_dir, seed):
    """2048x512 white fog with soft fractal-noise alpha. It repeats horizontally
    without a seam, so CSS can scroll it forever."""
    rng = random.Random(f'{seed}:fog')
    w, h = 2048, 512
    acc, total = None, 0.0
    # Octaves: coarse wisps first, finer detail with less weight. A square grid on a 4:1
    # image makes cells 4x wider than tall, so the fog streaks sideways.
    # Power-of-two grid widths keep the wrap exact.
    for gw, weight in ((8, 1.0), (16, 0.5), (32, 0.25), (64, 0.125), (128, 0.0625)):
        gh = gw
        grid = Image.frombytes('L', (gw, gh), rng.randbytes(gw * gh))
        # Lay three copies side by side and scale them up: the middle copy's edges are
        # interpolated from its own (wrapped) neighbours, so the result tiles perfectly.
        wrapped = Image.new('L', (gw * 3, gh))
        for i in range(3):
            wrapped.paste(grid, (i * gw, 0))
        octave = wrapped.resize((w * 3, h), Image.Resampling.BICUBIC)
        total += weight
        acc = octave if acc is None else Image.blend(acc, octave, weight / total)
    # Blur while still wrapped, then cut the middle copy out.
    acc = acc.filter(ImageFilter.GaussianBlur(8)).crop((w, 0, w * 2, h))
    acc = ImageOps.autocontrast(acc, cutoff=1)
    # Gaps between wisps: the thinner part of the noise becomes clear air.
    alpha = acc.point(lut(lambda v: 0.85 * smoothstep(0.3, 0.95, v)))
    # Fade to nothing at the top so the sheet has no hard upper edge.
    column = Image.new('L', (1, h))
    column.putdata([round(255 * smoothstep(0.0, 0.65, y / (h - 1))) for y in range(h)])
    alpha = ImageChops.multiply(alpha, column.resize((w, h), Image.Resampling.NEAREST))
    fog = Image.new('RGBA', (w, h), (255, 255, 255, 0))
    fog.putalpha(alpha)
    out_dir.mkdir(parents=True, exist_ok=True)
    fog.save(out_dir / 'fog.webp', 'WEBP', quality=80, method=4)
    print(f'  fog.webp  [{w}x{h}, RGBA]')


# ------------------------------------------------------------------- manifest

def write_manifest():
    """List every .webp/.png in assets/img (not raw/) as window.DESCENT_ASSETS."""
    entries = {}
    for f in sorted(IMG_DIR.iterdir()):
        if f.is_file() and f.suffix.lower() in ('.webp', '.png'):
            if f.stem in entries and f.suffix.lower() == '.png':
                continue                     # same name twice: prefer the .webp
            entries[f.stem] = f'assets/img/{f.name}'
    lines = [
        '/* GENERATED by tools/bake_images.py - do not edit by hand, rerun the script.',
        '   Loaded as a plain <script> (not fetched) so it also works from file://.',
        '   key = slot name (data-img in index.html), value = path from index.html. */',
        'window.DESCENT_ASSETS = {',
    ]
    items = [f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in entries.items()]
    lines.append(',\n'.join(items))
    lines.append('};')
    MANIFEST.write_text('\n'.join(line for line in lines if line) + '\n', encoding='utf-8')
    print(f'  manifest.js: {", ".join(entries) or "(empty)"}')


# ------------------------------------------------------------------------ list

def print_list():
    found, unknown = raw_photos()
    print(f'{"slot":<12} {"preset":<12} {"raw photo":<18} {"baked":<6} what to use')
    for key, (preset, hint) in SLOTS.items():
        raw = found[key].name if key in found else '-'
        baked = 'yes' if (IMG_DIR / f'{key}.webp').exists() else '-'
        print(f'{key:<12} {preset:<12} {raw:<18} {baked:<6} {hint}')
    if unknown:
        print('\nnot a slot name (ignored): ' + ', '.join(unknown))
    print('\npresets: ' + ', '.join(PRESETS))


# ------------------------------------------------------------------------ main

def main(argv=None):
    parser = argparse.ArgumentParser(
        description='Bake surveillance-style images for The Descent.',
        epilog='With no arguments: bake everything in assets/img/raw/ and rebuild the manifest.')
    parser.add_argument('photo', nargs='?', type=Path, help='a single photo to bake (needs --as)')
    parser.add_argument('--as', dest='slot', metavar='SLOT', help='slot key, e.g. tallman')
    parser.add_argument('--preset', choices=PRESETS, help="override the slot's preset")
    parser.add_argument('--textures', action='store_true', help='regenerate grain.png and fog.webp')
    parser.add_argument('--list', action='store_true', help='show slots, presets and raw photos')
    parser.add_argument('--out', type=Path, metavar='DIR',
                        help='write here instead of assets/img; the manifest is left alone')
    parser.add_argument('--seed', type=int, default=DEFAULT_SEED, help='random seed')
    args = parser.parse_args(argv)

    if args.list:
        print_list()
        return 0
    if args.photo and not args.slot:
        parser.error('a single photo needs --as SLOT, e.g. --as tallman')
    if args.slot and not args.photo:
        parser.error('--as needs a photo, e.g. bake_images.py my.jpg --as tallman')
    if args.preset and not args.photo:
        parser.error('--preset only works with a single photo')

    out_dir = args.out or IMG_DIR
    ok = True

    if args.photo:
        key = args.slot.lower()
        if key not in SLOTS and not args.preset:
            parser.error(f'unknown slot "{key}". Valid: {", ".join(SLOTS)} (or give --preset)')
        if not args.photo.is_file():
            parser.error(f'no such file: {args.photo}')
        print('baking 1 photo')
        if key not in SLOTS:
            print(f'  ! "{key}" is not a slot in index.html; the site will not show it yet')
        ok = bake(args.photo, key, args.preset or SLOTS[key][0], out_dir, args.seed)

    if args.textures:
        print('textures')
        make_grain(out_dir, args.seed)
        make_fog(out_dir, args.seed)

    if not args.photo and not args.textures:
        print('baking assets/img/raw/')
        ok = bake_all(out_dir, args.seed)
        # The CSS always expects these two; make them if they were never generated.
        if not (out_dir / 'grain.png').exists():
            make_grain(out_dir, args.seed)
        if not (out_dir / 'fog.webp').exists():
            make_fog(out_dir, args.seed)

    if args.out is None:
        write_manifest()
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
