import re
# Gemeinsamer Stil für die Unterlagen (Handbuch, Installationsanleitung) – reportlab, Schrift DejaVu
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem, Table, TableStyle, KeepTogether, PageBreak
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib import colors
from reportlab.lib.units import mm

pdfmetrics.registerFont(TTFont('S', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('SB', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))
pdfmetrics.registerFont(TTFont('SI', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily('S', normal='S', bold='SB', italic='SI', boldItalic='SB')

TEAL = colors.HexColor('#0f766e'); HELL = colors.HexColor('#e6f4f2'); ROT = colors.HexColor('#b42318'); ROTHELL = colors.HexColor('#fdecea'); GRAU = colors.HexColor('#666666')
ST = {
  'titel': ParagraphStyle('titel', fontName='SB', fontSize=24, leading=29, textColor=TEAL, spaceAfter=2),
  'unter': ParagraphStyle('unter', fontName='S', fontSize=11.5, leading=15, textColor=GRAU, spaceAfter=10),
  'h1': ParagraphStyle('h1', fontName='SB', fontSize=15.5, leading=19, textColor=TEAL, spaceBefore=12, spaceAfter=5),
  'h2': ParagraphStyle('h2', fontName='SB', fontSize=12, leading=15, textColor=colors.black, spaceBefore=8, spaceAfter=3),
  'p': ParagraphStyle('p', fontName='S', fontSize=10.3, leading=14.6, spaceAfter=5),
  'klein': ParagraphStyle('klein', fontName='S', fontSize=8.8, leading=12, textColor=GRAU, spaceAfter=4),
  'zelle': ParagraphStyle('zelle', fontName='S', fontSize=9.6, leading=12.8),
  'zelleb': ParagraphStyle('zelleb', fontName='SB', fontSize=9.6, leading=12.8),
  'box': ParagraphStyle('box', fontName='S', fontSize=10.3, leading=14.6),
}
_GLYPHEN = set(pdfmetrics.getFont('S').face.charToGlyph.keys())
def ohne_emoji(t):
    # Zeichen, die die Schrift nicht kennt (Emoji wie 📷 🔦), weglassen statt als Kästchen drucken
    t = ''.join(ch for ch in t if ord(ch) < 0x2000 or ord(ch) in _GLYPHEN)
    return re.sub(r'(„) +', r'\1', re.sub(r'  +', ' ', t)).replace('\ufe0f', '')
P = lambda t, s='p': Paragraph(ohne_emoji(t), ST[s])

def liste(items, nummern=False):
    return ListFlowable([ListItem(P(i), leftIndent=14, value=(n + 1 if nummern else None)) for n, i in enumerate(items)],
                        bulletType='1' if nummern else 'bullet', start=1 if nummern else '•', leftIndent=14, bulletFontName='SB' if nummern else 'S', bulletFontSize=10)

def tabelle(kopf, zeilen, breiten):
    daten = [[P(k, 'zelleb') for k in kopf]] + [[P(c, 'zelle') for c in z] for z in zeilen]
    t = Table(daten, colWidths=[b * mm for b in breiten], repeatRows=1)
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, 0), HELL), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                           ('LINEBELOW', (0, 0), (-1, -1), 0.3, colors.HexColor('#cccccc')),
                           ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 4)]))
    return t

def kasten(text, rot=False):
    t = Table([[P(text, 'box')]], colWidths=[174 * mm])
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), ROTHELL if rot else HELL),
                           ('LINEBEFORE', (0, 0), (0, -1), 3, ROT if rot else TEAL),
                           ('LEFTPADDING', (0, 0), (-1, -1), 9), ('RIGHTPADDING', (0, 0), (-1, -1), 9),
                           ('TOPPADDING', (0, 0), (-1, -1), 7), ('BOTTOMPADDING', (0, 0), (-1, -1), 7)]))
    return KeepTogether([Spacer(1, 3), t, Spacer(1, 6)])

def bauen(datei, titel, fuss, inhalt):
    def seite(c, d):
        c.saveState(); c.setFont('S', 8); c.setFillColor(GRAU)
        c.drawString(18 * mm, 10 * mm, fuss); c.drawRightString(192 * mm, 10 * mm, f'Seite {d.page}'); c.restoreState()
    doc = SimpleDocTemplate(datei, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm,
                            title=titel, author='Meine Gesundheit', subject=titel, creator='Meine Gesundheit')
    doc.build(inhalt, onFirstPage=seite, onLaterPages=seite)
