#!/usr/bin/env python3
"""Regenerate the site's cursor assets from the original Windows cursor pack.

    python3 tools/cursors/build-cursors.py

Reads  tools/cursors/cur.zip            (the original .cur/.ani pack)
Writes public/assets/cursors.css        (every cursor embedded as a data: URI -> no image files)
       public/assets/cursor-anim.png    (sprite sheet of the two animated cursors)

The whole site ships in under 100 files, so cursors are not stored as one file each:
  * the 19 static cursors (32px @1x + 64px @2x, hotspots preserved) are embedded in cursors.css
  * Busy.ani / Working.ani become ONE sprite sheet, 16 frames per row at 64px
    (row 0 = Busy -> cursor:wait, row 1 = Working -> cursor:progress). /assets/cursors.js
    loads it on demand and slices it into cursor images with <canvas>.
Browsers can't play .ani at all, hence the frames. Needs: Pillow.
"""
import base64, io, os, shutil, struct, zipfile
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CSS = os.path.join(ROOT, 'public', 'assets', 'cursors.css')
SHEET = os.path.join(ROOT, 'public', 'assets', 'cursor-anim.png')
OLD_DIR = os.path.join(ROOT, 'public', 'assets', 'cursors')   # previous layout (one PNG per cursor)
PACK = os.path.join(os.path.dirname(__file__), 'cur.zip')
SIZE = 32          # CSS px at 1x (Windows default cursor size); the @2x image is 64px
CELL = SIZE * 2    # sprite-sheet cell = the @2x size
FRAMES = 16

# slug -> .cur file in the pack
STATIC = {
    'normal': 'Normal', 'link': 'Link', 'help': 'Help', 'text': 'Text', 'precision': 'Precision',
    'move': 'Move', 'hresize': 'Horizontal Resize', 'vresize': 'Vertical Resize',
    'dresize1': 'Diagonal Resize 1',   # NW-SE  "\"
    'dresize2': 'Diagonal Resize 2',   # NE-SW  "/"
    'unavailable': 'Unavailable', 'zoom-in': 'Zoom-in', 'zoom-out': 'Zoom-out',
    'pan': 'Pan', 'closehand': 'Closehand',
    'handwriting': 'Handwriting', 'person': 'Person', 'pin': 'Pin', 'alternate': 'Alternate',
}
ANIMATED = {'busy': 'Busy', 'working': 'Working'}  # slug -> .ani file (row order in the sheet)

# every CSS cursor keyword -> slug of the image used for it
KEYWORDS = {
    'auto': 'normal', 'default': 'normal', 'context-menu': 'normal',
    'pointer': 'link', 'alias': 'link', 'copy': 'link',
    'help': 'help', 'text': 'text', 'vertical-text': 'text',
    'crosshair': 'precision', 'cell': 'precision',
    'move': 'move', 'all-scroll': 'move',
    'ew-resize': 'hresize', 'col-resize': 'hresize', 'e-resize': 'hresize', 'w-resize': 'hresize',
    'ns-resize': 'vresize', 'row-resize': 'vresize', 'n-resize': 'vresize', 's-resize': 'vresize',
    'nwse-resize': 'dresize1', 'nw-resize': 'dresize1', 'se-resize': 'dresize1',
    'nesw-resize': 'dresize2', 'ne-resize': 'dresize2', 'sw-resize': 'dresize2',
    'not-allowed': 'unavailable', 'no-drop': 'unavailable',
    'zoom-in': 'zoom-in', 'zoom-out': 'zoom-out',
    'grab': 'pan', 'grabbing': 'closehand',
    'wait': 'busy', 'progress': 'working',          # static first frame; cursors.js animates them
}
# pack cursors with no CSS keyword equivalent, exposed as extra variables
EXTRA = {'handwriting': 'default', 'person': 'pointer', 'pin': 'pointer', 'alternate': 'default'}


def cur_entries(buf):
    n = struct.unpack('<H', buf[4:6])[0]
    for i in range(n):
        w, h, _cc, _r, hx, hy, size, off = struct.unpack('<BBBBHHII', buf[6 + 16 * i:22 + 16 * i])
        yield (w or 256), (h or 256), hx, hy, buf[off:off + size]


def load_static(buf):
    """-> (256px RGBA image, hotspot at SIZE px taken from the pack's own 32x32 entry)"""
    big = hot = None
    for w, h, hx, hy, data in cur_entries(buf):
        if w == 256:
            big = Image.open(io.BytesIO(data)).convert('RGBA')
        if w == SIZE:
            hot = (hx, hy)
    return big, hot


def ani_frames(buf):
    frames, pos = [], 12
    while pos + 8 <= len(buf):
        cid, sz = buf[pos:pos + 4], struct.unpack('<I', buf[pos + 4:pos + 8])[0]
        if cid == b'LIST' and buf[pos + 8:pos + 12] == b'fram':
            p, end = pos + 12, pos + 8 + sz
            while p + 8 <= end:
                c, s = buf[p:p + 4], struct.unpack('<I', buf[p + 4:p + 8])[0]
                if c == b'icon':
                    frames.append(buf[p + 8:p + 8 + s])
                p += 8 + s + (s & 1)
        pos += 8 + sz + (sz & 1)
    return frames


def png_bytes(img, colors):
    """Palette-quantized PNG (these cursors are flat black/white art, so this is visually lossless)."""
    q = img.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    buf = io.BytesIO()
    q.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


def data_uri(b):
    return 'url(data:image/png;base64,' + base64.b64encode(b).decode() + ')'


def main():
    shutil.rmtree(OLD_DIR, ignore_errors=True)
    z = zipfile.ZipFile(PACK)
    images, hotspots = {}, {}       # slug -> (1x data uri, 2x data uri) / (hx, hy)

    for slug, name in STATIC.items():
        big, hot = load_static(z.read(name + '.cur'))
        images[slug] = tuple(data_uri(png_bytes(big.resize((SIZE * k,) * 2, Image.LANCZOS), 64)) for k in (1, 2))
        hotspots[slug] = hot

    sheet = Image.new('RGBA', (CELL * FRAMES, CELL * len(ANIMATED)))
    for row, (slug, name) in enumerate(ANIMATED.items()):
        frames = ani_frames(z.read(name + '.ani'))
        assert len(frames) == FRAMES, (name, len(frames))
        hots = set()
        for i, fr in enumerate(frames):
            w, h, hx, hy, _data = next(cur_entries(fr))
            hots.add((hx * SIZE // w, hy * SIZE // h))
            img = Image.open(io.BytesIO(fr)).convert('RGBA').resize((128, 128), Image.LANCZOS)
            sheet.paste(img.resize((CELL, CELL), Image.LANCZOS), (i * CELL, row * CELL))
            if i == 0:   # frame 0 is the static fallback used by cursors.css
                images[slug] = tuple(data_uri(png_bytes(img.resize((SIZE * k,) * 2, Image.LANCZOS), 256)) for k in (1, 2))
        assert len(hots) == 1, f'{name}: hotspot differs between frames {hots}'   # cursors.js reuses frame 0's
        hotspots[slug] = hots.pop()
    open(SHEET, 'wb').write(png_bytes(sheet, 256))

    def value(slug, kw, mode):
        hx, hy = hotspots[slug]
        a, b = f'var(--i-{slug})', f'var(--i-{slug}-2x)'
        if mode == 'plain':
            return f'{a} {hx} {hy}, {kw}'
        fn = 'image-set' if mode == 'std' else '-webkit-image-set'
        return f'{fn}({a} 1x, {b} 2x) {hx} {hy}, {kw}'

    entries = [(f'--cur-{kw}', slug, kw) for kw, slug in KEYWORDS.items()]
    entries += [(f'--cur-{s}', s, fb) for s, fb in EXTRA.items()]

    def block(mode, indent):
        pad = ' ' * indent
        return '\n'.join(f'{pad}{var}: {value(slug, kw, mode)};' for var, slug, kw in entries)

    img_vars = '\n'.join(f'  --i-{s}: {a};\n  --i-{s}-2x: {b};' for s, (a, b) in images.items())
    probe = 'url(/x.png)'
    css = f"""/* GENERATED by tools/cursors/build-cursors.py from tools/cursors/cur.zip. Do not edit by hand.

   The site uses ONE cursor pack, everywhere. Rules for anyone editing CSS or JS:
     - never write a raw cursor keyword (cursor:pointer, cursor:wait, ...). Write the variable instead:
           cursor: var(--cur-pointer, pointer);
     - every page must load this file (see scripts/check-cursors.js, which enforces both rules).
   Variables exist for every CSS cursor keyword (--cur-pointer, --cur-grab, --cur-not-allowed, ...)
   plus the pack extras --cur-handwriting, --cur-person, --cur-pin and --cur-alternate.
   The images are embedded below (--i-*) so the site needs no cursor image files. */

:root {{
{img_vars}
}}

/* 1x image everywhere */
:root {{
{block('plain', 2)}
}}

/* crisp 1x/2x where the browser supports image-set() in cursor */
@supports (cursor: image-set({probe} 1x, {probe} 2x) 0 0, auto) {{
  :root {{
{block('std', 4)}
  }}
}}
@supports (cursor: -webkit-image-set({probe} 1x, {probe} 2x) 0 0, auto) and (not (cursor: image-set({probe} 1x, {probe} 2x) 0 0, auto)) {{
  :root {{
{block('webkit', 4)}
  }}
}}

/* Base: the whole document inherits the pack's arrow, so anything that doesn't set its own
   cursor shows it. Zero-specificity :where() so any real site rule still wins. */
html {{ cursor: var(--cur-default, auto); }}

/* Browsers give these elements their own built-in cursor, which would bypass the pack. */
:where(a:any-link, area:any-link) {{ cursor: var(--cur-pointer, pointer); }}
:where(input:not([type]), input[type="text"], input[type="email"], input[type="search"], input[type="url"],
       input[type="tel"], input[type="password"], input[type="number"], input[type="date"],
       input[type="datetime-local"], input[type="month"], input[type="time"], input[type="week"],
       textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]) {{
  cursor: var(--cur-text, text);
}}
"""
    with open(CSS, 'w') as f:
        f.write(css)
    print(f'cursors.css {os.path.getsize(CSS):,} bytes | cursor-anim.png {os.path.getsize(SHEET):,} bytes ({sheet.size[0]}x{sheet.size[1]})')
    print('hotspots:', hotspots)


main()
