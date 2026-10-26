#!/usr/bin/env python3
"""Export the operational Markdown guide to standalone HTML and a printable PDF.

Optional documentation tools only: pip install markdown-it-py reportlab.
No network requests, environment secrets or production services are used.
"""
from __future__ import annotations

from html import escape
from pathlib import Path
import re
from urllib.parse import unquote

from markdown_it import MarkdownIt
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, Frame, KeepTogether, PageTemplate, Paragraph, Preformatted,
)

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs/GUIA_OPERACION.md"
OUT = ROOT / "output/pdf"
OUT.mkdir(parents=True, exist_ok=True)
PDF = OUT / "guia-operacion-dojirapp.pdf"
HTML = OUT / "guia-operacion-dojirapp.html"
md = MarkdownIt("commonmark", {"html": False})
tokens = md.parse(SOURCE.read_text())


def slug(text: str) -> str:
    return re.sub(r"[^\w\s-]", "", text.lower()).strip().replace(" ", "-")


for index, token in enumerate(tokens):
    if token.type == "heading_open":
        token.attrSet("id", slug(tokens[index + 1].content))


def link_target(href: str, *, pdf: bool) -> str:
    if href.startswith(("#", "https://", "http://", "mailto:")):
        return href
    destination = (SOURCE.parent / href.split("#", 1)[0]).resolve()
    rel = destination.relative_to(ROOT).as_posix()
    fragment = "#" + href.split("#", 1)[1] if "#" in href else ""
    return ("https://github.com/Raysus/dojapp/blob/main/" if pdf else "../../") + rel + fragment


for token in tokens:
    for child in token.children or []:
        if child.type == "link_open":
            child.attrSet("href", link_target(child.attrGet("href") or "", pdf=False))

html_body = md.renderer.render(tokens, md.options, {})
HTML.write_text('''<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Dojirapp · Guía de operación</title>
<style>
:root{font-family:system-ui,-apple-system,sans-serif;color:#173044;background:#eaf0f4;line-height:1.65}
body{margin:0}main{max-width:900px;margin:32px auto;background:white;padding:48px 56px;box-shadow:0 12px 40px #132f4012}
.edition{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:#287387}
h1{font-size:34px;line-height:1.18;letter-spacing:-.025em}h2{margin-top:48px;padding-top:18px;border-top:2px solid #dce8ee;font-size:24px;line-height:1.3;scroll-margin-top:24px}
h3{margin-top:30px;font-size:19px}a{color:#096885;text-decoration-thickness:1px;text-underline-offset:3px;overflow-wrap:anywhere}
pre{background:#f0f5f8;padding:16px;border-left:3px solid #398ba1;border-radius:3px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.5}
code{font-family:ui-monospace,monospace;font-size:.89em;background:#f0f5f8;padding:1px 3px}pre code{padding:0;font-size:inherit;background:none}
li{margin:7px 0}p,li{overflow-wrap:anywhere}footer{margin-top:40px;border-top:1px solid #dce8ee;padding-top:18px;color:#536d7d;font-size:13px}
@media(max-width:650px){main{margin:0;padding:24px}h1{font-size:28px}}
@media print{body{background:white}main{margin:0;padding:0;box-shadow:none}h2,h3{break-after:avoid}pre{font-size:10px}a{color:inherit}.edition{color:inherit}}
</style></head><body><main>
<div class="edition">Manual operativo · lectura sin conexión</div>
''' + html_body + '''
<footer>Fuente editable: docs/GUIA_OPERACION.md. Los enlaces externos requieren Internet.
También puedes abrir <a href="guia-operacion-dojirapp.pdf">la copia PDF</a> o imprimir esta página.
Este archivo no carga fuentes, imágenes ni scripts de Internet.</footer>
</main></body></html>''')

# Use bundled/system fonts when available; built-in fonts are a portable fallback.
font_dir = Path("/usr/share/fonts/truetype/dejavu")
if (font_dir / "DejaVuSans.ttf").exists():
    for name, filename in [
        ("Guide", "DejaVuSans.ttf"), ("GuideBold", "DejaVuSans-Bold.ttf"),
        ("GuideItalic", "DejaVuSans-Oblique.ttf"),
        ("GuideBoldItalic", "DejaVuSans-BoldOblique.ttf"),
        ("GuideMono", "DejaVuSansMono.ttf"),
    ]:
        candidate = font_dir / filename
        if not candidate.exists():
            candidate = font_dir / ("DejaVuSans-Bold.ttf" if "Bold" in name else "DejaVuSans.ttf")
        pdfmetrics.registerFont(TTFont(name, str(candidate)))
    pdfmetrics.registerFontFamily("Guide", normal="Guide", bold="GuideBold", italic="GuideItalic", boldItalic="GuideBoldItalic")
    font, bold, mono = "Guide", "GuideBold", "GuideMono"
else:
    font, bold, mono = "Helvetica", "Helvetica-Bold", "Courier"

styles = getSampleStyleSheet()
styles.add(ParagraphStyle("GuideBody", fontName=font, fontSize=9.5, leading=13.6,
                          textColor=colors.HexColor("#173044"), spaceAfter=8,
                          alignment=TA_LEFT, splitLongWords=True))
styles.add(ParagraphStyle("GuideTitle", parent=styles["GuideBody"], fontName=bold,
                          fontSize=25, leading=30, spaceAfter=18, keepWithNext=True))
styles.add(ParagraphStyle("GuideSection", parent=styles["GuideBody"], fontName=bold,
                          fontSize=15.2, leading=20, spaceBefore=17, spaceAfter=9,
                          keepWithNext=True))
styles.add(ParagraphStyle("GuideSubsection", parent=styles["GuideBody"], fontName=bold,
                          fontSize=11, leading=15, spaceBefore=11, spaceAfter=7,
                          keepWithNext=True))
styles.add(ParagraphStyle("GuideCode", fontName=mono, fontSize=7.2, leading=10.5,
                          leftIndent=8, rightIndent=8, borderPadding=8,
                          backColor=colors.HexColor("#f0f5f8"), spaceBefore=4, spaceAfter=11))


def inline_markup(token) -> str:
    chunks = []
    for child in token.children or []:
        kind = child.type
        if kind == "text":
            chunks.append(escape(child.content))
        elif kind == "code_inline":
            chunks.append(f'<font name="{mono}" size="8">{escape(child.content)}</font>')
        elif kind in {"softbreak", "hardbreak"}:
            chunks.append(" " if kind == "softbreak" else "<br/>")
        elif kind == "strong_open": chunks.append("<b>")
        elif kind == "strong_close": chunks.append("</b>")
        elif kind == "em_open": chunks.append("<i>")
        elif kind == "em_close": chunks.append("</i>")
        elif kind == "link_open":
            href = child.attrGet("href") or ""
            if href.startswith("#"):
                href = unquote(href)
            # HTML rendering has already normalized repository-relative links.
            if href.startswith("../../"):
                href = "https://github.com/Raysus/dojapp/blob/main/" + href[6:]
            chunks.append(f'<link href="{escape(href, quote=True)}" color="#096885">')
        elif kind == "link_close": chunks.append("</link>")
        else:
            raise ValueError(f"Unsupported inline token: {kind}")
    return "".join(chunks)


class GuideDoc(BaseDocTemplate):
    def afterFlowable(self, flowable):
        if hasattr(flowable, "guide_bookmark"):
            key, label, level = flowable.guide_bookmark
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(label, key, level=level, closed=False)


def page_frame(canvas, doc):
    canvas.saveState()
    canvas.setFont(font, 7)
    canvas.setFillColor(colors.HexColor("#536d7d"))
    canvas.drawString(48, A4[1] - 30, "DOJIRAPP  /  GUÍA DE OPERACIÓN")
    canvas.drawRightString(A4[0] - 48, A4[1] - 30, "Referencia: 26 octubre 2026")
    canvas.setStrokeColor(colors.HexColor("#dce8ee"))
    canvas.line(48, 38, A4[0] - 48, 38)
    canvas.drawString(48, 25, "Sin contraseñas · Conservar junto a tus respaldos y código")
    canvas.drawRightString(A4[0] - 48, 25, f"Página {doc.page}")
    canvas.restoreState()


doc = GuideDoc(str(PDF), pagesize=A4, leftMargin=48, rightMargin=48,
               topMargin=48, bottomMargin=51, title="Dojirapp: guía de desarrollo, despliegue y recuperación",
               author="Dojirapp", pageCompression=1)
doc.addPageTemplates(PageTemplate(id="manual", frames=[
    Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height,
          leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
], onPage=page_frame))

story = []
lists = []
item_prefix = None
for index, token in enumerate(tokens):
    kind = token.type
    if kind == "heading_open":
        inline = tokens[index + 1]
        style = {"h1": "GuideTitle", "h2": "GuideSection", "h3": "GuideSubsection"}[token.tag]
        para = Paragraph(inline_markup(inline), styles[style])
        para.guide_bookmark = (token.attrGet("id"), inline.content, int(token.tag[1]) - 1)
        story.append(para)
    elif kind == "paragraph_open":
        inline = tokens[index + 1]
        style = ParagraphStyle("ListBody", parent=styles["GuideBody"],
                               leftIndent=14 * len(lists), bulletIndent=14 * max(0, len(lists) - 1),
                               bulletFontName=font, bulletFontSize=9,
                               spaceAfter=6 if lists else 8)
        story.append(Paragraph(inline_markup(inline), style, bulletText=item_prefix))
        item_prefix = None
    elif kind in {"ordered_list_open", "bullet_list_open"}:
        lists.append({"ordered": kind == "ordered_list_open", "next": int(token.attrGet("start") or 1)})
    elif kind == "list_item_open":
        current = lists[-1]
        item_prefix = f'{current["next"]}.' if current["ordered"] else "•"
        current["next"] += 1
    elif kind in {"ordered_list_close", "bullet_list_close"}:
        lists.pop()
        item_prefix = None
    elif kind == "fence":
        content = token.content.rstrip().replace("—", "-").replace("–", "-")
        width = max((pdfmetrics.stringWidth(line, mono, 7.2) for line in content.splitlines()), default=0)
        if width > doc.width - 16:
            raise ValueError(f"Code line too wide for print; reflow source: {content[:100]}")
        story.append(KeepTogether([Preformatted(content, styles["GuideCode"])]))
    elif kind in {"inline", "heading_close", "paragraph_close", "list_item_close"}:
        pass
    else:
        raise ValueError(f"Unsupported block token: {kind}")

doc.build(story)
print(PDF)
print(HTML)
