# Kurzanleitung (03), Funktionen ausführlich (02), Kurzfakten (01) für Version 2.0
# Aufruf: python3 kurz.py <ausgabe-ordner>
import sys, os
from pdfstil import *
O = sys.argv[1]
FUSS = lambda t: f'Meine Gesundheit · {t} · Version 2.0 · Stand Dezember 2026'

# ---------- 03 Kurzanleitung ----------
S = [P('Meine Gesundheit', 'titel'), P('Kurzanleitung – so nutzt du die App · Version 2.0', 'unter'),
     P('Die 6 wichtigsten Regeln', 'h1'),
     liste(['Passwort auf Papier an <b>zwei getrennten Orten</b> aufbewahren – ohne Passwort sind die Daten weg.',
            'Regelmäßig sichern: USB-Stick koppeln, automatisch sichern lassen, zweite Kopie an einen anderen Ort.',
            'Passwort-Karte (QR-Code) wie einen Haustürschlüssel behandeln.',
            'Eingelesene Dateien danach aus „Downloads“ löschen.',
            'Keine Bildschirmfotos von Gesundheitsdaten.',
            'Erklärungen sind Orientierung – entscheiden immer mit Arzt oder Apotheke.'], True),
     P('Einrichten (einmalig)', 'h1'),
     tabelle(['Schritt', 'Was zu tun ist'], [
         ['1', 'Android-App installieren (Anleitung 07). Kleeblatt-Symbol antippen.'],
         ['2', 'Passwort festlegen: 5–6 zufällige Wörter. Auf Papier schreiben, an zwei Orten aufbewahren.'],
         ['3', 'Mehr → Profil &amp; Vorerkrankungen ausfüllen, auch Geschlecht, Allergien, Notfallkontakt, Impfungen.'],
         ['4', 'Mehr → Sicherheit &amp; Einstellungen: Fingerabdruck einschalten, Passwort-Karte drucken.'],
         ['5', 'Mehr → Sicherung &amp; Austausch: USB-Stick wählen, „automatisch sichern“ an, einmal „Jetzt auf Stick sichern“.'],
         ['6', 'Mehr → Notfall-Infokarte und Notfall-Anleitung drucken.'],
     ], [18, 156]),
     P('Briefe und Befunde einscannen', 'h1'),
     tabelle(['Schritt', 'Was zu tun ist'], [
         ['1', '„Scannen“ → Seite flach hinlegen, bei Bedarf „Licht an“ und Zoom → auslösen. Ein Herz zeigt: Seite ist drin.'],
         ['2', 'Weitere Seiten desselben Briefs direkt hinterher. Der Text wird schon währenddessen gelesen.'],
         ['3', '„Fertig“. Der nächste Brief kann sofort folgen.'],
         ['4', 'Im Dokument „Prüfen“: Text mit dem Foto vergleichen, vor allem Zahlen, und korrigieren.'],
         ['5', '„Ablageort des Papier-Originals“ eintragen, „✓ Geprüft – Fotos löschen“ tippen.'],
     ], [18, 156]),
     P('Wo finde ich was?', 'h1'),
     tabelle(['Ich möchte …', 'So geht es'], [
         ['einen Brief verstehen', 'Dokument öffnen → „Erklärung“'],
         ['durch Briefe blättern', 'Dokument öffnen → nach links/rechts wischen'],
         ['Wichtiges markieren', 'In der Liste den Stern ☆ antippen; „Nur wichtige“ zeigt nur diese'],
         ['Text aus einem Brief übernehmen', 'Text markieren → Als Kontakt / In Notizblock / Für KI-Frage'],
         ['Laborwerte im Verlauf sehen', 'Mehr → Laborwerte im Verlauf (auch als PDF)'],
         ['den Arztbesuch vorbereiten', 'Laufzettel → Beschwerden und Fragen → PDF'],
         ['einen Medikamentenplan einlesen', 'Mehr → Meine Medikamente → „Plan fotografieren“ oder „Plan/Liste als PDF oder Bild“'],
         ['sehen, was ich früher genommen habe', 'Meine Medikamente → Reiter „Verlauf“ oder „Abgesetzt“'],
         ['an Tabletten erinnert werden', 'Meine Medikamente → „Einnahme-Erinnerung“ → Kalenderdatei öffnen'],
         ['mir schnell etwas notieren', 'Mehr → Notizblock → schreiben, Zettel fotografieren oder diktieren'],
         ['eine Karte für die Geldbörse', 'Mehr → Notfall-Infokarte drucken'],
         ['eine Übersicht fürs Krankenhaus', 'Mehr → Gesundheits-Zusammenfassung drucken'],
         ['im Internet nachfragen', 'Mehr → Internet-Recherche → Anonyme Zusammenfassung'],
         ['Daten sichern', 'Mehr → Sicherung &amp; Austausch → „Jetzt auf Stick sichern“'],
         ['Handy und Tablet abgleichen', 'Sicherung des anderen Geräts öffnen → „Zusammenführen“'],
     ], [62, 112]),
     P('Gut zu wissen', 'h1'),
     liste(['Die App sperrt sich von selbst. Öffnen mit Passwort, Fingerabdruck oder Passwort-Karte.',
            'Nach einem neuen Fingerabdruck am Tablet oder einer Passwort-Änderung den Fingerabdruck in der App neu einschalten.',
            '„✓ geprüft“ = gegen zwei Quellen geprüft. „Empfehlung“ = vorsichtiger Rat ohne Beleg. „nicht bestätigt“ = noch ungeprüft.',
            'Bei akuten Beschwerden: Notruf 112.',
            'Alles Weitere steht im ausführlichen Handbuch (04).'])]
bauen(os.path.join(O, '03_Kurzanleitung.pdf'), 'Meine Gesundheit – Kurzanleitung', FUSS('Kurzanleitung'), S)

# ---------- 02 Funktionen ausführlich ----------
def block(titel, punkte): return [P(titel, 'h2'), liste(punkte)]
S = [P('Meine Gesundheit', 'titel'), P('Was die App kann – ausführlich · Version 2.0', 'unter'),
     kasten('<b>Kurz gesagt:</b> Eine private App für Android-Tablet und -Handy, in der du Arztbriefe, Befunde, Laborwerte, Medikamente und eigene Notizen '
            'sicher sammelst, verstehst und für Arztbesuche aufbereitest – komplett offline und verschlüsselt. Nichts verlässt das Gerät, außer du gibst es selbst weiter.'),
     P('Grundsätze', 'h1'),
     tabelle(['Grundsatz', 'Was das bedeutet'], [
         ['Offline', 'Die Android-App hat keine Internet-Berechtigung. Kein Server, keine Cloud, kein Konto.'],
         ['Verschlüsselt', 'Alles wird mit AES-256 verschlüsselt; der Schlüssel entsteht aus deinem Passwort (600.000 Runden PBKDF2).'],
         ['Geprüftes Wissen', 'Medizinisches ist gegen mindestens zwei offizielle Quellen geprüft oder sichtbar als „nicht bestätigt“ markiert. Ratschläge ohne Beleg stehen getrennt als „Empfehlung“.'],
         ['Unter Vorbehalt', 'Erklärungen sind Hilfen zum Verstehen, keine Diagnose und keine Therapie-Empfehlung.'],
     ], [36, 138]),
     P('Funktionen', 'h1')]
S += block('Dokumente sammeln', [
    '<b>Scannen in der App:</b> Fotos landen nicht in der Galerie, sondern sofort verschlüsselt. Zoom, Taschenlampe, und beim Auslösen bleibt das Bild kurz stehen und ein Herz erscheint.',
    '<b>Schnelle Texterkennung:</b> Bilder werden vor dem Lesen verkleinert, bis zu zwei Seiten gleichzeitig gelesen, schon während du weiter fotografierst. Fortschritt „x von n Seiten“.',
    '<b>PDFs mit Textebene</b> (Scanner, ePA) werden direkt übernommen, ohne neue Texterkennung.',
    '<b>Prüfen:</b> Foto und Text nebeneinander; „Geprüft“ löscht die Fotos, der Text bleibt.',
    '<b>Automatisch benannt</b> nach „Briefdatum – Absender – Art“; Absender als Kontakt übernehmen; Ablageort des Papier-Originals notieren.',
    '<b>Ordner und Tresor</b> für richtig eingescannte Originale, die als Datei bleiben sollen.',
    '<b>Import:</b> PDFs, Bilder, Textdateien und ePA-Exporte (PDF oder FHIR/JSON).'])
S += block('Dokumente durchblättern (neu in 2.0)', [
    'Liste mit Vorschaubild, Titel, Datum und Textanfang; Volltextsuche.',
    'Stern für Wichtiges, Filter „Nur wichtige“.',
    'Mehrere auswählen: verschieben, verschlüsselt teilen, löschen.',
    'Im Dokument nach links/rechts wischen = nächstes/vorheriges Dokument.',
    'Text markieren → „Als Kontakt speichern“, „In Notizblock“ oder „Für KI-Frage“ (anonymisiert, vorher angezeigt).'])
S += block('Verstehen', [
    'Rund 480 Fachbegriffe und 200 Abkürzungen in einfacher Sprache; unbekannte Wörter in Bausteine zerlegt.',
    '95 Laborwerte mit Bewertung. Vorrang hat der Normbereich im Dokument; sonst Richtwerte, bei 14 Werten getrennt nach Frau und Mann. Bei sechs stark methodenabhängigen Werten gilt nur der Laborbereich.',
    'ICD-10-Codes mit amtlicher Bedeutung (ICD-10-GM 2026, alle geprüft).',
    'Handlungsanweisungen („nüchtern“, „Kontrolle in 4 Wochen“) hervorgehoben; Erklärung als PDF.',
    'Laborwerte im Verlauf als Tabelle und PDF.'])
S += block('Medikamente (erweitert in 2.0)', [
    'Reiter Aktuell, Verlauf (Zeitleiste) und Abgesetzt; Änderungen werden mit Datum festgehalten.',
    'Medikationsplan mit Data-Matrix-Code offline lesen.',
    '<b>Neu:</b> Listen ohne Code (Krankenkassen-App, Klinikplan, Zettel) als Foto oder PDF einlesen; Abgleich neu/gleich/geändert/fehlt; jeder Eintrag wird bestätigt.',
    'Hinweise „Wofür“ und „Beachten“ zu rund 200 Wirkstoffen (159 davon gegen zwei Quellen geprüft).',
    'Wechselwirkungs-Check (62 Regeln, 61 geprüft), auch über vergangene Zeiträume.',
    'Einnahme-Erinnerungen als Kalenderdatei, Tabletten-/Reiseplan und Apotheken-Rückfrage als PDF.'])
S += block('Notizblock (neu in 2.0)', [
    'Notizen schreiben; alles sofort verschlüsselt.',
    'Zettel fotografieren: nur der Text bleibt, das Foto wird nicht gespeichert (Handschrift wird oft nur teilweise erkannt).',
    'Diktieren mit der Offline-Spracherkennung des Geräts (nur Android-App, nichts geht ins Internet).',
    'Notiz als Dokument ablegen.'])
S += block('Arztbesuch und Notfall', [
    'Laufzettel als PDF mit Vorschlag-Funktion für Fragen.',
    'Gesundheits-Zusammenfassung (Kurzakte) für Krankenhaus und neue Ärzte.',
    '<b>Neu:</b> Notfall-Infokarte – eine Seite plus Karte zum Falten für die Geldbörse, Blutverdünner und Insulin hervorgehoben, mit Stand-Datum und Hinweis, wenn sie veraltet ist.',
    '<b>Neu:</b> Notfall-Anleitung zum Abheften für Angehörige (neues Gerät, Passwort vergessen, Stick verloren), ohne Passwort.',
    'Wichtige Kontakte mit Telefon zum Antippen, auch als PDF.'])
S += block('Termine, Vorsorge, Impfungen', [
    'Erinnerungen und Kontrolltermine als Kalenderdatei, auf Wunsch mit neutralem Titel.',
    'Vorsorge passend zum Alter (Quelle: Gemeinsamer Bundesausschuss); Impf-Auffrischungen.'])
S += block('Recherche ohne Persönliches', [
    'Anonyme Zusammenfassung zum Kopieren; Antwort zurückholen, echte Angaben werden wieder eingesetzt.',
    '<b>Neu:</b> Liste „Immer schwärzen“ für eigene Wörter, tolerant gegen Lesefehler der Texterkennung.'])
S += block('Sicherheit', [
    'Passwort; <b>neu:</b> Fingerabdruck (Android-App) und Passwort-Karte mit QR-Code.',
    'Automatische Sperre, Sichtschutz in der App-Übersicht, Bildschirmfotos gesperrt (Android-App).',
    'Bei Fehlversuchen: wachsende Wartezeit, optional verschlüsseltes Foto, Alarm, Selbstlöschung (Standard aus).'])
S += block('Sichern und mehrere Geräte (erweitert in 2.0)', [
    'Verschlüsselte Sicherung (.ghb); Sicherungen aus Version 1.0 bleiben lesbar.',
    '<b>Neu:</b> USB-Stick fest koppeln, automatische Sicherung beim Entsperren (die fünf neuesten bleiben), große Scans verschlüsselt auf den Stick auslagern.',
    '<b>Neu:</b> Zusammenführen statt nur Ersetzen – für Handy und Tablet; Doppelte erkannt, Löschungen bleiben gelöscht.',
    'Notfall-Paket mit Notfall-Viewer, der die Sicherung auch ohne App öffnet.'])
S += [P('Was die App bewusst nicht tut', 'h1'),
      liste(['Keine Diagnosen, keine Therapie-Empfehlungen.', 'Keine Verbindung zu ePA, Krankenkasse oder Cloud.',
             'Kein automatisches Hochladen.', 'Kein Wiederherstellen eines vergessenen Passworts.']),
      Spacer(1, 6), P('Diese App ist ein persönliches Hilfsmittel und kein Medizinprodukt. Alle Angaben ohne Gewähr.', 'klein')]
bauen(os.path.join(O, '02_Funktionen_ausfuehrlich.pdf'), 'Meine Gesundheit – Funktionen ausführlich', FUSS('Funktionen ausführlich'), S)

# ---------- 01 Kurzfakten (1 Seite, zweispaltig) ----------
K = [('Sicher &amp; offline', 'Keine Internet-Berechtigung, alles AES-256-verschlüsselt. Passwort, Fingerabdruck oder Passwort-Karte (QR). Auto-Sperre.'),
     ('Scannen ohne Galerie', 'Kamera in der App, Zoom und Licht, Herz beim Auslösen. Text wird schon beim Fotografieren gelesen.'),
     ('Blättern wie im Ordner', 'Liste mit Vorschau, Stern, Ordner, wischen zum nächsten Brief, Text markieren und übernehmen.'),
     ('Verständlich erklärt', 'Fachbegriffe, Abkürzungen, ICD-Codes, Laborwerte (Frau/Mann getrennt), Laborverlauf.'),
     ('Medikamente', 'Aktuell, Verlauf, Abgesetzt. Plan mit oder ohne Code einlesen, Wechselwirkungs-Check, Erinnerungen.'),
     ('Notizblock', 'Schreiben, Zettel fotografieren, offline diktieren.'),
     ('Arztbesuch', 'Laufzettel, Gesundheits-Zusammenfassung, Apotheken-Rückfrage, Kontakte als PDF.'),
     ('Notfall', 'Notfall-Infokarte für die Geldbörse und Notfall-Anleitung für Angehörige.'),
     ('Termine &amp; Vorsorge', 'Kalender-Erinnerungen mit neutralem Titel, Kassen-Vorsorge nach Alter, Impfungen.'),
     ('Anonym recherchieren', 'Persönliches wird geschwärzt, eigene Liste „Immer schwärzen“, Antwort zurückholen.'),
     ('Sichern &amp; abgleichen', 'Automatisch auf USB-Stick, große Scans auslagern, Handy und Tablet zusammenführen.'),
     ('Geprüftes Wissen', 'Fakten gegen zwei offizielle Quellen geprüft, Empfehlungen getrennt, Ungeprüftes markiert.')]
zellen = [[P(f'<font color="#0f766e"><b>■ {t}</b></font><br/>{x}', 'zelle') for t, x in K[i:i + 2]] for i in range(0, len(K), 2)]
tab = Table(zellen, colWidths=[87 * mm, 87 * mm]); tab.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('BOTTOMPADDING', (0, 0), (-1, -1), 9), ('LEFTPADDING', (0, 0), (-1, -1), 2)]))
S = [P('Meine Gesundheit', 'titel'), P('Was die App kann – auf einen Blick · Version 2.0', 'unter'),
     kasten('Private Android-App für deine Gesundheitsunterlagen: komplett offline, verschlüsselt, ohne Konto und ohne Cloud.'), Spacer(1, 4), tab, Spacer(1, 6),
     P('Alle Erklärungen sind vereinfachte Hilfen zum Verstehen und ersetzen keine ärztliche oder pharmazeutische Beratung.', 'klein')]
bauen(os.path.join(O, '01_Kurzfakten.pdf'), 'Meine Gesundheit – Kurzfakten', FUSS('Kurzüberblick'), S)
