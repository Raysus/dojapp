"""Outline bundled fonts so social artwork renders identically without system fonts.
Run: uv run --with fonttools python scripts/brand-share.py
"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen

root = Path(__file__).resolve().parent.parent
fonts = {name: TTFont(root / 'resources/fonts' / file) for name, file in {
    'display': 'Oswald-SemiBold.ttf', 'body': 'Sora-Regular.ttf'}.items()}

def line(parts, font_name, size, x, y):
    font = fonts[font_name]
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
    scale = size / font['head'].unitsPerEm
    baseline = y + size * .85
    elements = []
    advance = 0
    for text, colour in parts:
        for char in text:
            name = cmap[ord(char)]
            pen = SVGPathPen(glyphs)
            glyphs[name].draw(pen)
            commands = pen.getCommands()
            if commands:
                elements.append(f'<path fill="{colour}" transform="translate({x + advance * scale:.4f} {baseline:.4f}) scale({scale:.8f} {-scale:.8f})" d="{commands}"/>')
            advance += font['hmtx'][name][0]
    return '\n'.join(elements)

white, gold = '#f3efe6', '#e0b45a'
svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">',
       '<rect width="1200" height="630" fill="#070806"/>',
       '<image href="__BRAND_MARK__" x="72" y="64" width="112" height="112"/>',
       line([('DOJIRAPP', white)], 'display', 66, 210, 87),
       line([('TU ESCUELA ', white), ('EN UNA APP', gold)], 'display', 72, 72, 246),
       line([('Asistencia, pagos y avances en un solo lugar.', white)], 'body', 30, 72, 381),
       line([('Menos planillas. Más tiempo para enseñar.', gold)], 'body', 28, 72, 449),
       '<rect x="72" y="554" width="1056" height="4" fill="#e0b45a"/>', '</svg>']
(root / 'src/assets/brand-share.svg').write_text('\n'.join(svg) + '\n')

# Shared outlined lockups for profile kits, covers and social posts.
for suffix, tagline in [('', True), ('-plain', False)]:
    lockup = ['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360">',
              '<image href="__BRAND_MARK__" x="40" y="40" width="280" height="280"/>',
              line([('DOJIRAPP', white)], 'display', 128, 350, 70)]
    if tagline:
        lockup.append(line([('Tu escuela en una app', white)], 'body', 36, 350, 230))
    lockup.append('</svg>')
    (root / f'src/assets/brand-lockup{suffix}.svg').write_text('\n'.join(lockup) + '\n')
