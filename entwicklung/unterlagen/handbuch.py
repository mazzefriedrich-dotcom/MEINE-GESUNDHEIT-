# Ausführliches Handbuch (dokumente/04_Handbuch_ausfuehrlich.pdf) für Version 2.0
# Aufruf: python3 handbuch.py <ausgabe.pdf>
import sys
from pdfstil import *

# Adresse der Web-App als 2. Argument (steht bewusst nicht im Code, damit das Prüfpaket keinen Kontonamen enthält)
WEBADRESSE = sys.argv[2] if len(sys.argv) > 2 else '(Adresse der Web-App, siehe 00_LIES-MICH)'

S = []
S += [P('Meine Gesundheit', 'titel'), P('Ausführliches Handbuch · Version 2.0 · Stand Dezember 2026', 'unter'),
      kasten('<b>Kurz gesagt:</b> „Meine Gesundheit“ ist eine private App für Android-Tablet und -Handy. Du sammelst darin Arztbriefe, Befunde, '
             'Laborwerte, Medikamente und eigene Notizen an einem Ort, lässt dir Fachbegriffe erklären und bereitest Arztbesuche vor. '
             'Die App arbeitet <b>komplett ohne Internet</b> und <b>verschlüsselt alles</b> mit deinem Passwort. Nichts verlässt das Gerät, '
             'außer du gibst es selbst weiter.'),
      P('Dieses Handbuch erklärt in Ruhe, was die App kann, wie man sie einrichtet und benutzt und worauf man achten sollte. '
        'Du musst es nicht am Stück lesen: Die Kapitel stehen für sich. Wer schnell anfangen will, liest Kapitel 1 bis 3 '
        'und schlägt den Rest bei Bedarf nach.')]

S += [P('Inhalt', 'h1'), tabelle(['Kapitel', 'Worum es geht'], [
    ['1  Wofür die App da ist', 'Zweck, Grundsätze, was sie bewusst nicht tut'],
    ['2  Installieren und einrichten', 'Android-App, erster Start, Passwort, Profil'],
    ['3  Öffnen und sperren', 'Passwort, Fingerabdruck, Passwort-Karte mit QR-Code'],
    ['4  Dokumente hereinholen', 'Scannen, Dateien und PDFs, ePA, Prüfen und Ablegen'],
    ['5  Dokumente finden und durchblättern', 'Liste, Vorschau, Stern, Ordner, Wischen, Text markieren'],
    ['6  Verstehen', 'Fachbegriffe, Laborwerte, ICD-Codes, Fakt und Empfehlung'],
    ['7  Medikamente', 'Liste, Verlauf, Plan einlesen, Wechselwirkungen, Erinnerungen'],
    ['8  Notizblock', 'Schreiben, Zettel fotografieren, diktieren'],
    ['9  Arztbesuch, Notfall, Ausdrucke', 'Laufzettel, Zusammenfassung, Notfall-Infokarte, Notfall-Anleitung'],
    ['10 Termine, Vorsorge, Impfungen', 'Erinnerungen als Kalenderdatei'],
    ['11 Recherche ohne Persönliches', 'Anonymisieren, „Immer schwärzen“, KI-Fragen'],
    ['12 Sichern und Geräte', 'Sicherung, USB-Stick, Zusammenführen, neues Gerät'],
    ['13 Sicherheit im Alltag', 'Die wichtigsten Regeln, Schutz bei Fehlversuchen'],
    ['14 Wenn etwas nicht klappt', 'Häufige Fragen und Lösungen'],
    ['15 Über diese App', 'Wer sie betreut, Grenzen, Hinweise'],
], [62, 112])]

# 1
S += [PageBreak(), P('1  Wofür die App da ist', 'h1'),
      P('Gesundheitsunterlagen sind meist verstreut: Briefe in Ordnern, PDFs in der ePA-App der Krankenkasse, Laborzettel, '
        'Medikamentenpläne, eigene Notizen. Dazu kommt Fachsprache, die schwer zu verstehen ist. Die App soll'),
      liste(['alle Unterlagen an <b>einem sicheren Ort</b> bündeln,',
             'Fachbegriffe, Laborwerte und Medikamente <b>verständlich erklären</b> – als Orientierung, nicht als Diagnose,',
             'den <b>Arztbesuch vorbereiten</b>, zum Beispiel mit einem Laufzettel zum Ausdrucken,',
             'im <b>Notfall</b> helfen: mit einer Notfall-Infokarte für die Geldbörse und einer Anleitung für Angehörige,',
             'eine <b>Recherche im Internet</b> erlauben, ohne persönliche Daten preiszugeben,',
             'an <b>Termine, Kontrollen und Vorsorge</b> erinnern.']),
      P('Grundsätze', 'h2'),
      tabelle(['Grundsatz', 'Was das bedeutet'], [
          ['Offline', 'Die Android-App hat keine Internet-Berechtigung. Android lässt sie gar nicht ins Netz. Es gibt keinen Server, keine Cloud, kein Konto.'],
          ['Verschlüsselt', 'Alle Inhalte – Texte, Fotos, PDFs, Einstellungen – werden mit AES-256 verschlüsselt. Der Schlüssel entsteht aus deinem Passwort und existiert nur, solange die App offen ist.'],
          ['Anonym', 'Keine Anmeldung, kein Tracking, keine Werbung.'],
          ['Geprüftes Wissen', 'Medizinische Angaben werden gegen mindestens zwei offizielle Quellen geprüft. Was geprüft ist, zeigt „✓ geprüft“ mit Quelle. Was nicht geprüft ist, steht als „nicht durch Quelle bestätigt“ da. Vorsichtige Ratschläge ohne Beleg sind als „💡 Empfehlung“ getrennt.'.replace('💡 ', '')],
          ['Unter Vorbehalt', 'Erklärungen sind vereinfachte Hilfen zum Verstehen. Sie ersetzen keine ärztliche oder pharmazeutische Beratung.'],
      ], [36, 138]),
      P('Was die App bewusst nicht tut', 'h2'),
      liste(['Sie stellt keine Diagnosen und gibt keine Therapie-Empfehlungen.',
             'Sie verbindet sich nicht mit der ePA, der Krankenkasse oder einer Cloud.',
             'Sie lädt nichts automatisch irgendwohin hoch.',
             'Sie kann ein <b>vergessenes Passwort nicht wiederherstellen</b>. Das ist Absicht: So kommt auch sonst niemand an die Daten.'])]

# 2
S += [P('2  Installieren und einrichten', 'h1'),
      P('Es gibt die App in zwei Formen mit demselben Inhalt: als <b>Android-App</b> (empfohlen, eine Datei „MeineGesundheit-2.0.apk“) '
        'und als <b>Web-App</b>, die man einmal über Chrome installiert. Für das Tablet ist die Android-App die bessere Wahl: '
        'Nur dort gibt es Fingerabdruck, Diktieren und den bequemen Zugriff auf den USB-Stick.'),
      P('Android-App installieren', 'h2'),
      P('Die genaue Schritt-für-Schritt-Anleitung steht in <b>07_Android-App_installieren.pdf</b>. In Kürze: APK-Datei auf einen USB-Stick kopieren, '
        'Stick mit OTG-Adapter ans Tablet, in der Dateien-App antippen, die einmalige Sicherheitsabfrage von Android erlauben, installieren. '
        'Eine neue Version wird einfach über die alte installiert; die Daten bleiben erhalten.'),
      P('Erster Start: den Tresor anlegen', 'h2'),
      liste(['Das Kleeblatt-Symbol „Meine Gesundheit“ antippen.',
             'Ein <b>Passwort festlegen</b>. Gut sind 5 bis 6 zufällige Wörter, zum Beispiel „Tulpe Fahrrad Wolke Sieben Kaffee“. So etwas ist lang, sicher und trotzdem gut abzutippen.',
             'Das Passwort <b>auf Papier aufschreiben</b> und an <b>zwei getrennten Orten</b> aufbewahren, etwa zu Hause im Ordner und bei einer Vertrauensperson. '
             'Ein Passwort-Manager allein reicht nicht: Auf einem neuen Gerät braucht er erst Internet und seine eigene Anmeldung.',
             'Später unter Mehr → Sicherheit &amp; Einstellungen die <b>Passwort-Karte</b> drucken und den <b>Fingerabdruck</b> einrichten (Kapitel 3).'], True),
      kasten('<b>Ganz wichtig:</b> Ohne Passwort kann niemand die Daten öffnen – auch nicht der Entwickler der App. '
             'Wer das Passwort verliert und keine Passwort-Karte hat, verliert alle Daten.', True),
      P('Das Profil ausfüllen', 'h2'),
      P('Unter <b>Mehr → Profil &amp; Vorerkrankungen</b> trägst du Name, Geburtsdatum, Adresse, Krankenkasse, Blutgruppe, Allergien, Diagnosen, Operationen, '
        'Implantate, Notfallkontakt, Hausarzt sowie Angaben zu Patientenverfügung, Vorsorgevollmacht und Organspende ein. '
        'Das lohnt sich aus drei Gründen:'),
      liste(['Die Angaben landen automatisch im Laufzettel, in der Zusammenfassung und auf der Notfall-Infokarte.',
             'Beim Anonymisieren werden genau diese Angaben zuverlässig geschwärzt.',
             'Das <b>Geschlecht</b> sorgt dafür, dass Laborwerte mit dem richtigen Richtwert verglichen werden. Bei 14 Werten (zum Beispiel Leberwerte, Kreatinin, Ferritin, Hämoglobin) '
             'unterscheiden sich die Normalbereiche für Frauen und Männer deutlich.']),
      P('Die Web-App (falls gewünscht)', 'h2'),
      P('Die Web-App liegt unter ' + WEBADRESSE + '. Dort liegt nur der Programmcode, nie deine Daten. '
        'Link in Chrome öffnen, eine Minute warten, bis alles geladen ist, dann Menü ⋮ → „App installieren“. Danach läuft auch sie ohne Internet. '
        'Daten wandern nicht von selbst zwischen Web-App und Android-App – dafür nimmt man eine Sicherung (Kapitel 12).')]

# 3
S += [P('3  Öffnen und sperren', 'h1'),
      P('Die App ist ein Tresor. Beim Öffnen fragt sie nach dem Passwort. Sie sperrt sich von selbst, wenn sie eine Weile nicht benutzt wird '
        'oder in den Hintergrund geht. Die Zeit lässt sich unter Mehr → Sicherheit &amp; Einstellungen einstellen. Mit „🔒 Sperren“ oben rechts sperrst du sofort.'),
      P('Entsperren ohne langes Tippen', 'h2'),
      P('Unter <b>Mehr → Sicherheit &amp; Einstellungen → „Entsperren ohne langes Tippen“</b> gibt es zwei bequeme Wege:'),
      tabelle(['Weg', 'So funktioniert es', 'Gut zu wissen'], [
          ['👆 Fingerabdruck', 'Einmal „Fingerabdruck einschalten“ und das Passwort eingeben. Danach erscheint beim Öffnen automatisch die Fingerabdruck-Abfrage.',
           'Nur in der Android-App, ab Android 11, und nur wenn am Tablet selbst schon ein Fingerabdruck eingerichtet ist. Das Passwort wird dafür mit einem Schlüssel im Sicherheitschip des Geräts verschlüsselt.'],
          ['🔑 Passwort-Karte', '„Passwort-Karte drucken“ erzeugt ein Blatt mit QR-Code. Auf dem Sperrbildschirm „Mit Passwort-Karte (QR) entsperren“ antippen und die Kamera auf den Code halten.',
           'Die Karte <b>ist</b> der Schlüssel: Wer sie hat, kommt in die App. Darum sicher aufbewahren, nie zusammen mit dem Tablet. Das Passwort steht zusätzlich lesbar darauf, falls die Kamera ausfällt.'],
      ], [32, 72, 70]),
      kasten('Das <b>Passwort bleibt trotzdem nötig</b>: zum Einlesen einer Sicherung, auf einem neuen Gerät, nach einer Passwort-Änderung und '
             'wenn am Tablet neue Fingerabdrücke angelegt wurden. Dann schaltet sich der Fingerabdruck in der App aus Sicherheitsgründen ab und muss neu eingerichtet werden.'),
      P('Passwort ändern', 'h2'),
      P('Unter Mehr → Sicherheit &amp; Einstellungen → „🔑 Passwort ändern“. Danach: neue Passwort-Karte drucken und die alte vernichten, '
        'den Fingerabdruck neu einschalten und gleich eine neue Sicherung machen. Ältere Sicherungen öffnen sich weiter nur mit dem alten Passwort.')]

# 4
S += [P('4  Dokumente hereinholen', 'h1'),
      P('Scannen in der App', 'h2'),
      P('Am besten fotografierst du Briefe direkt in der App mit „📷 Scannen“. Die Fotos landen <b>nicht</b> in der Galerie, sondern werden sofort verschlüsselt.'),
      liste(['Brief flach hinlegen, gut ausleuchten, Seite formatfüllend ins Bild nehmen.',
             'Den runden Auslöser antippen. Das Bild bleibt kurz stehen und ein Herz erscheint – so siehst du, dass die Seite aufgenommen ist.',
             'Bei Bedarf hilft <b>🔦 Licht an</b> (Taschenlampe) und der <b>Zoom</b>-Regler.',
             'Weitere Seiten desselben Briefs aufnehmen. Schon während du fotografierst, liest die App den Text der fertigen Seiten.',
             '„Fertig“ antippen. Der nächste Brief kann sofort folgen.'], True),
      P('Laborbefunde so fotografieren, dass die Spalte mit dem Normbereich mit drauf ist – dann vergleicht die App mit dem Bereich deines Labors.', 'klein'),
      P('Dateien, PDFs und ePA', 'h2'),
      liste(['„📁 Datei / PDF“: PDFs, Bilder und Textdateien einlesen. PDFs mit Textebene (etwa vom Scanner oder aus der ePA) werden ohne neue Texterkennung übernommen – das geht schnell und fehlerfrei.',
             '„🏥 ePA / FHIR“: Exporte aus der elektronischen Patientenakte. Eine ausführliche Anleitung steht in der App unter Mehr → „Daten aus der ePA übernehmen“.',
             'Nach dem Einlesen die Originaldatei aus „Downloads“ löschen – dort liegt sie unverschlüsselt.',
             '🔐 <b>Tresor</b>: Für richtig eingescannte Originale, die du als Datei behalten willst (Ausweise, Genehmigungen, Impfpass, Patientenverfügung). Diese Dateien bleiben verschlüsselt gespeichert.']),
      P('Prüfen und ablegen', 'h2'),
      P('Unter „🔍 Prüfen“ siehst du links das Foto und rechts den erkannten Text. Zahlen und Einheiten bitte kurz vergleichen und Lesefehler korrigieren. '
        'Mit „Geprüft“ wird das Foto gelöscht, nur der Text bleibt – das Papier-Original bewahrst du auf. Trage unter „📂 Ablageort des Papier-Originals“ ein, wo es liegt, '
        'zum Beispiel „Ordner Blau, Fach 2“.'),
      P('Die App benennt Dokumente selbst nach „Briefdatum – Absender – Art“, erkennt Kontrolltermine und schlägt neue Absender als Kontakt vor.')]

# 5
S += [P('5  Dokumente finden und durchblättern', 'h1'),
      liste(['Die <b>Liste</b> zeigt zu jedem Dokument ein kleines Vorschaubild, Titel, Datum und den Textanfang. Mit dem Suchfeld findest du Wörter im gesamten Text.',
             'Mit dem <b>☆ Stern</b> markierst du wichtige Dokumente; „★ Nur wichtige“ zeigt nur diese.',
             '<b>Ordner</b> (zum Beispiel nach Arzt oder Fachrichtung) legst du mit „+ Ordner“ an.',
             '„☑ Mehrere auswählen“: mehrere Dokumente auf einmal verschieben, verschlüsselt teilen oder löschen.',
             'Im geöffneten Dokument <b>wischst du nach links oder rechts</b>, um zum nächsten oder vorherigen Dokument zu blättern – wie bei Briefen in einem Ordner. Hoch und runter blättert durch die Seiten.']),
      P('Text markieren und weiterverwenden', 'h2'),
      P('Im Textfeld eines Dokuments kannst du ein Stück Text markieren. Dann erscheint ein kleines Menü:'),
      liste(['<b>Als Kontakt speichern</b> – zum Beispiel Name und Telefonnummer einer Praxis aus dem Briefkopf.',
             '<b>📝 In Notizblock</b> – etwas, das du dir merken oder fragen willst.',
             '<b>Für KI-Frage</b> – nur das markierte Stück, vorher anonymisiert. Die App zeigt dir genau, was geteilt würde.'])]

# 6
S += [P('6  Verstehen', 'h1'),
      P('Öffnest du ein Dokument, erklärt die App automatisch, was darin steht:'),
      liste(['<b>Fachbegriffe und Abkürzungen</b> in einfacher Sprache (rund 480 Begriffe und 200 Abkürzungen). Unbekannte Wörter zerlegt sie in Bausteine, etwa „Gastr-itis = Magen + Entzündung“.',
             '<b>Laborwerte</b> (95 Werte) mit Bewertung hoch, niedrig oder normal.',
             '<b>ICD-10-Codes</b> (Diagnoseschlüssel) mit ihrer amtlichen Bedeutung.',
             '<b>Medikamente</b> mit „Wofür“ und „Beachten“.',
             'Sätze mit Handlungsanweisungen wie „Kontrolle in 4 Wochen“ oder „nüchtern“ werden hervorgehoben.']),
      P('Laborwerte richtig lesen', 'h2'),
      liste(['Steht im Befund ein Normbereich, nimmt die App <b>immer diesen</b>. Das ist der genaueste Vergleich.',
             'Sonst nimmt sie einen allgemeinen Richtwert für Erwachsene, bei 14 Werten getrennt für Frauen und Männer (Geschlecht im Profil eintragen).',
             'Bei sechs Werten hängt das Ergebnis so stark von der Messmethode ab, dass es keinen sinnvollen allgemeinen Richtwert gibt (fT3, löslicher Transferrinrezeptor, TPO- und TSH-Rezeptor-Antikörper, CCP-Antikörper, Folsäure). '
             'Dort steht „Bereich deines Labors gilt“.',
             'Unter <b>Mehr → Laborwerte im Verlauf</b> siehst du alle Werte über die Zeit als Tabelle, auf Wunsch als PDF.']),
      P('Fakt, Empfehlung und „nicht bestätigt“', 'h2'),
      tabelle(['Kennzeichen', 'Bedeutung'], [
          ['✓ geprüft (mit Quelle)', 'Die Aussage ist gegen mindestens zwei unabhängige offizielle Quellen geprüft, etwa Fachinformation, NHS, Leitlinien oder amtliche Gesundheitsportale. Stand Dezember 2026: 165 von 202 Medikamenten, 61 von 62 Wechselwirkungen, 50 von 95 Laborwerten, 286 von 480 Fachbegriffen, 97 von 203 Abkürzungen, 104 von 137 Wortbausteinen, alle ICD-Codes.'],
          ['Empfehlung', 'Ein vorsichtiger Rat ohne ausdrücklichen Beleg, etwa „langsam aufstehen“ oder „keinen Alkohol dazu“. Er bleibt drin, weil er nicht schadet, ist aber sichtbar vom geprüften Fakt getrennt.'],
          ['nur durch eine Quelle bestätigt', 'Eine offizielle Quelle bestätigt den Text, eine zweite fehlt noch (87 Fachbegriffe, 57 Abkürzungen, 2 Medikamente). Meist richtig, aber mit Vorsicht lesen.'],
          ['allgemeine Abkürzung', 'Alltagskürzel wie „re.“ oder „ca.“ ohne medizinische Aussage. Dafür braucht es keine Fachquelle.'],
          ['nicht durch Quelle bestätigt', 'Noch nicht vollständig geprüft. Mit Vorsicht lesen und im Zweifel nachfragen.'],
      ], [44, 130]),
      kasten('Die Erklärungen entstehen automatisch. Sie können unvollständig sein oder bei Lesefehlern der Texterkennung danebenliegen. '
             'Bei akuten Beschwerden wie Brustschmerz, Atemnot, Lähmung oder starker Blutung: <b>Notruf 112</b>, nicht die App.', True)]

# 7
S += [P('7  Medikamente', 'h1'),
      P('Unter <b>Mehr → Meine Medikamente</b> stehen drei Reiter:'),
      tabelle(['Reiter', 'Was du dort siehst'], [
          ['Aktuell', 'Alles, was du jetzt nimmst – mit Stärke, Einnahmeschema (zum Beispiel 1-0-1), Grund und den Hinweisen der App. Darunter mögliche Wechselwirkungen.'],
          ['Verlauf', 'Eine Zeitleiste: wann welches Medikament begonnen, geändert oder abgesetzt wurde. Wechselwirkungen werden auch für vergangene Zeiträume geprüft.'],
          ['Abgesetzt', 'Frühere Medikamente. Mit „↩ Wieder aufnehmen“ holst du eines zurück.'],
      ], [28, 146]),
      P('Einen Plan einlesen', 'h2'),
      liste(['<b>Bundeseinheitlicher Medikationsplan mit Code:</b> „📷 Plan fotografieren“ – ganze Seite mit dem Code unten rechts. Der Code wird offline gelesen.',
             '<b>Liste ohne Code</b> (zum Beispiel aus der Krankenkassen-App, ein Klinikplan oder ein handschriftlicher Zettel): als Foto oder über „📄 Plan/Liste als PDF oder Bild“. '
             'Die App liest Name, Stärke und Einnahme heraus und vergleicht mit deiner Liste: <b>neu</b>, <b>gleich</b>, <b>geändert</b> oder <b>fehlt</b>.',
             'Du bestätigst jeden Eintrag einzeln. Ist es ein vollständiger neuer Plan, kannst du fehlende Medikamente als abgesetzt markieren lassen. Abgesetzte werden nicht still wieder aufgenommen.']),
      P('Wechselwirkungen', 'h2'),
      P('Die App prüft deine Medikamente gegeneinander auf bekannte, wichtige Kombinationen. Wichtig: Der Check kennt nur häufige Fälle. '
        '„Keine Warnung“ heißt nicht „sicher“. Medikamente nie eigenmächtig absetzen oder ändern, sondern mit Arzt oder Apotheke sprechen.'),
      P('Erinnerungen, Reise und Apotheke', 'h2'),
      liste(['„⏰ Einnahme-Erinnerung“ erzeugt aus den Einnahmezeiten eine Kalenderdatei mit täglichen Erinnerungen. Der Kalender erinnert auch, wenn die App zu ist.',
             'Tablettenplan / Reiseplan als PDF mit Abhak-Liste und benötigter Tablettenmenge.',
             'Apotheken-Rückfrage als PDF: Medikamentenliste, mögliche Wechselwirkungen, vorbereitete Fragen.'])]

# 8
S += [P('8  Notizblock', 'h1'),
      P('Unter <b>Mehr → Notizblock</b> sammelst du Gedanken, Fragen für den nächsten Arzttermin oder Beobachtungen.'),
      liste(['„✍️ Neue Notiz“: einfach schreiben, alles wird sofort verschlüsselt gespeichert.',
             '„📷 Zettel fotografieren“: Die App liest den Text vom Zettel. Das Foto selbst wird <b>nicht</b> gespeichert, nur der Text. '
             'Achtung: Handschrift erkennt die Texterkennung oft nur teilweise – bitte nachlesen und verbessern.',
             '„🎤 Diktieren“: Notiz einsprechen. Das geht nur in der Android-App und nur mit der <b>Offline-Spracherkennung</b> des Geräts – es geht nichts ins Internet. '
             'Falls es nicht klappt: in den Android-Einstellungen unter Sprache bzw. Spracheingabe das deutsche Offline-Sprachpaket herunterladen.',
             '„📄 Als Dokument ablegen“ macht aus einer Notiz ein Dokument in der Liste.'])]

# 9
S += [P('9  Arztbesuch, Notfall und Ausdrucke', 'h1'),
      tabelle(['Ausdruck', 'Wo', 'Wofür'], [
          ['Laufzettel', 'unten „Laufzettel“', 'Für den Arzttermin: Anlass, Beschwerden, Diagnosen, Allergien, Medikamente, Wechselwirkungen, auffällige Werte, deine Fragen und Platz für Notizen des Arztes. „✨ Vorschlag erstellen“ schlägt passende Fragen vor.'],
          ['Gesundheits-Zusammenfassung', 'Mehr, ganz oben', 'Kurzakte auf 1 bis 3 Seiten für Krankenhaus, Notaufnahme oder neue Ärzte.'],
          ['🆘 Notfall-Infokarte', 'Mehr', 'Eine Seite für Ersthelfer und Notarzt, dazu unten eine Karte zum Ausschneiden und Falten für die Geldbörse. Blutverdünner und Insulin sind hervorgehoben. Mit Stand-Datum.'],
          ['📄 Notfall-Anleitung', 'Mehr', 'Ein Blatt zum Abheften für Angehörige: Was tun bei neuem Tablet, vergessenem Passwort, verlorenem Stick. Mit Linien zum Eintragen, wo Passwort-Karten und Sticks liegen. Enthält kein Passwort.'],
          ['Kontaktliste, Laborverlauf, Erklärung', 'jeweilige Ansicht', 'Als PDF zum Ausdrucken oder Mitnehmen.'],
      ], [36, 30, 108]),
      kasten('Die Notfall-Infokarte veraltet, sobald sich Medikamente ändern. Die App merkt sich, wann du sie gedruckt hast, und zeigt unter Mehr einen Hinweis, '
             'wenn sich seitdem Medikamente geändert haben oder der Druck älter als ein halbes Jahr ist. Dann neu drucken und die alte Karte vernichten.'),
      P('Ausdrucke und PDFs sind <b>nicht verschlüsselt</b>. Nur gezielt weitergeben und nach dem Drucken aus „Downloads“ löschen. '
        'Tipp ohne App: Der Hausarzt kann einen Notfalldatensatz auf der Gesundheitskarte speichern, den jede Notaufnahme lesen kann.', 'klein')]

# 10
S += [P('10  Termine, Vorsorge und Impfungen', 'h1'),
      liste(['Unter <b>Termine</b> stehen Erinnerungen und vorgeschlagene Kontrolltermine aus Dokumenten. „📅 In Kalender“ übergibt sie als Kalenderdatei.',
             '„🩺 Vorsorge-Erinnerungen“ zeigt, welche Früherkennung die Kasse zahlt – passend zum Alter (Quelle: Gemeinsamer Bundesausschuss).',
             '<b>Impfungen</b> trägst du im Profil ein. Bei Auffrischungen legt die App die nächste Erinnerung an.',
             'Kalender liegen meist in der Cloud. Lass deshalb „Neutrale Titel“ eingeschaltet: Dann steht im Kalender nur „Erinnerung“.'])]

# 11
S += [P('11  Recherche ohne Persönliches', 'h1'),
      P('Manchmal möchte man etwas im Internet nachlesen oder eine KI fragen. Dafür ersetzt die App persönliche Angaben durch Platzhalter wie [PERSON_1].'),
      liste(['Mehr → <b>Internet-Recherche</b>: Diagnosen, Medikamente und Laborverlauf als Text ohne Namen, Ärzte, Kliniken und genaue Daten.',
             'Erkannt werden Namen, Geburtsdatum, Adresse, Telefon, Versicherten- und Fallnummern und Daten – besonders zuverlässig, wenn sie im Profil stehen.',
             'Im Profil gibt es die Liste <b>„Immer schwärzen“</b> für eigene Wörter, etwa Familiennamen, den Wohnort oder den Arbeitgeber. Sie wird auch gefunden, wenn die Texterkennung sie leicht falsch gelesen hat (zum Beispiel „Mül1er“ statt „Müller“).',
             'Die Antwort fügst du über „↩️ Antwort zurückholen“ wieder ein: Die App setzt die echten Angaben zurück und speichert sie als Notiz.']),
      kasten('Lies den anonymisierten Text <b>immer selbst durch</b>, bevor du ihn irgendwo einfügst. Automatik findet nicht alles. '
             'Auch ohne Namen können seltene Erkrankungen plus Ort und Datum Rückschlüsse erlauben. Antworten aus dem Internet oder von einer KI können falsch sein.')]

# 12
S += [P('12  Sichern und mehrere Geräte', 'h1'),
      P('Die Daten liegen nur auf diesem Gerät. Geht es kaputt oder verloren, sind sie ohne Sicherung weg. Darum ist die Sicherung genauso wichtig wie das Passwort.'),
      P('Sicherung als Datei', 'h2'),
      liste(['Mehr → <b>Sicherung &amp; Austausch</b> → „💾 Sicherung exportieren“ erzeugt eine verschlüsselte Datei mit der Endung <b>.ghb</b>.',
             'Ohne Passwort ist sie unlesbar. Sie darf deshalb auf einem USB-Stick, einem PC oder sogar in einem Cloud-Ordner liegen.',
             'Empfehlung: nach jedem wichtigen neuen Dokument, mindestens einmal im Monat. Die App erinnert, wenn die letzte Sicherung älter als 14 Tage ist.',
             'Einlesen: Mehr → Sicherung &amp; Austausch → „📂 Datei öffnen“.']),
      P('USB-Stick fest koppeln', 'h2'),
      P('In der Karte „🔌 USB-Stick / Festplatte“ wählst du einmal mit „Stick wählen“ einen Ordner auf dem Stick (Tablet: Stick mit OTG-Adapter einstecken). Danach:'),
      liste(['„💾 Jetzt auf Stick sichern“ schreibt eine verschlüsselte Sicherung und prüft sie gleich nach dem Schreiben.',
             'Ist <b>automatisch sichern</b> eingeschaltet, sichert die App bei jedem Entsperren, wenn der Stick steckt und sich etwas geändert hat. Die fünf neuesten automatischen Sicherungen bleiben, ältere werden gelöscht.',
             '„📦 Große Scans auslagern“: Große Scan-Dateien wandern verschlüsselt auf den Stick und machen auf dem Tablet Platz. In der App sind sie mit „liegt auf Stick“ markiert und öffnen sich, wenn der Stick steckt. Zurückholen geht jederzeit.',
             '„🔌 Notfall-Paket speichern“ legt die Sicherung zusammen mit dem <b>Notfall-Viewer</b> ab – einer Datei, die die Sicherung auch ohne App am PC öffnet.']),
      kasten('Ein Stick kann verloren gehen oder kaputtgehen. Deshalb gehört <b>immer eine zweite Sicherung an einen anderen Ort</b>, zum Beispiel ein zweiter Stick bei einer Vertrauensperson. '
             'Automatische Stick-Sicherungen öffnen sich mit dem App-Passwort. Nach einer Passwort-Änderung gleich neu sichern.', True),
      P('Zwei Geräte abgleichen (zum Beispiel Handy und Tablet)', 'h2'),
      P('Beim Einlesen einer Sicherung fragt die App:'),
      tabelle(['Auswahl', 'Was passiert'], [
          ['Zusammenführen', 'Neue Einträge kommen dazu. Gibt es einen Eintrag auf beiden Geräten, gewinnt der zuletzt geänderte. Doppelte werden erkannt. Was auf einem Gerät gelöscht wurde, bleibt gelöscht. Das ist der richtige Weg für zwei Geräte.'],
          ['Ersetzen', 'Alles auf diesem Gerät wird durch den Inhalt der Sicherung ersetzt. Richtig für ein neues oder leeres Gerät.'],
      ], [38, 136]),
      P('Neues Tablet oder Gerät kaputt', 'h2'),
      liste(['App auf dem neuen Gerät installieren und ein Passwort festlegen.',
             'Stick einstecken → Mehr → Sicherung &amp; Austausch → „📂 Datei öffnen“ → die neueste Datei „MeineGesundheit-Auto-…“ wählen.',
             'Das Passwort der Sicherung eingeben (das alte App-Passwort) → „Ersetzen“.',
             'Prüfen, ob alles da ist. Dann Fingerabdruck und USB-Stick neu einrichten.'], True),
      P('Alte Sicherungen bleiben lesbar: Sicherungen aus Version 1.0 öffnen sich auch in Version 2.0. Das wird bei jedem Update automatisch geprüft.', 'klein')]

# 13
S += [P('13  Sicherheit im Alltag', 'h1'),
      P('Die sieben wichtigsten Regeln', 'h2'),
      liste(['Passwort auf Papier an <b>zwei getrennten Orten</b> aufbewahren. Passwort-Karte genauso sorgfältig.',
             'Regelmäßig sichern, eine Kopie an einem <b>anderen Ort</b>.',
             'Keine Bildschirmfotos von Gesundheitsdaten (in der Android-App ohnehin gesperrt).',
             'Eingelesene Originaldateien aus „Downloads“ löschen.',
             'Ausdrucke nur gezielt weitergeben, alte Notfall-Infokarten vernichten.',
             'Tablet mit eigener Bildschirmsperre (PIN oder Fingerabdruck) schützen und Android aktuell halten.',
             'Erklärungen sind Orientierung – Entscheidungen immer mit Arzt oder Apotheke.'], True),
      P('Schutz bei falschen Passwörtern', 'h2'),
      P('Unter Mehr → Sicherheit &amp; Einstellungen lässt sich einstellen, was bei falschen Eingaben passiert:'),
      liste(['Wartezeit, die mit jedem Fehlversuch wächst (immer an).',
             'Optional ein <b>Foto mit der Frontkamera</b> ab dem zweiten Fehlversuch – verschlüsselt gespeichert, nur nach dem Entsperren sichtbar.',
             'Optional ein Alarmton.',
             'Optional die <b>Selbstlöschung</b> nach 20 oder 30 Fehlversuchen. Standard: aus. Nur mit aktueller Sicherung einschalten.']),
      P('Tastatur und Kalender', 'h2'),
      P('In der Tastatur-App (zum Beispiel Gboard) unter Einstellungen → Datenschutz „Personalisierung“ bzw. „Lernen aus Eingaben“ abschalten, '
        'damit Gesundheitsbegriffe nicht ins Wörterbuch wandern. Kopierter Text wird nach 60 Sekunden aus der Zwischenablage gelöscht.')]

# 14
S += [P('14  Wenn etwas nicht klappt', 'h1'),
      tabelle(['Problem', 'Lösung'], [
          ['Passwort vergessen', 'Passwort-Karte holen und den QR-Code scannen oder das Passwort abtippen. Ohne Karte und ohne Passwort lassen sich die Daten nicht öffnen.'],
          ['Fingerabdruck geht nicht mehr', 'Normal, wenn am Tablet ein neuer Finger gespeichert wurde. Mit Passwort öffnen und den Fingerabdruck in der App neu einschalten.'],
          ['Text falsch erkannt', 'Unter „🔍 Prüfen“ korrigieren. Beim nächsten Mal besser ausleuchten, „🔦 Licht an“ nutzen, Seite flach hinlegen.'],
          ['Diktieren geht nicht', 'Nur in der Android-App. In den Android-Einstellungen das deutsche Offline-Sprachpaket herunterladen und dem Mikrofon zustimmen.'],
          ['Stick wird nicht gefunden', 'Stick neu einstecken, in der Stick-Karte „Anderen Ordner wählen“ und den Ordner noch einmal auswählen. Manche Sticks brauchen das Dateisystem FAT32 oder exFAT.'],
          ['„Liegt auf Stick“ öffnet sich nicht', 'Den Stick einstecken, auf dem der Scan liegt. Ohne diesen Stick ist die Datei nicht erreichbar – deshalb immer eine zweite Sicherung.'],
          ['App startet nicht nach Update', 'Nicht deinstallieren (das löscht alle Daten). Tablet neu starten. Hilft das nicht, den Betreuer fragen (Kapitel 15).'],
          ['Sicherung lässt sich nicht öffnen', 'Das Passwort der Sicherung ist das App-Passwort zum Zeitpunkt der Sicherung – vielleicht das alte.'],
      ], [46, 128])]

# 15
S += [P('15  Über diese App', 'h1'),
      P('Unter <b>Mehr → Über diese App</b> und auf dem Sperrbildschirm unter „Über diese App“ steht, wer die App gebaut hat und betreut. '
        'Vor dem Passwort sind dort nur Name und E-Mail zu sehen. Anschrift und Telefon trägt man in der App selbst ein; sie sind nur nach dem Entsperren sichtbar.'),
      P('Bei Fragen, Fehlern oder einer vermuteten Sicherheitslücke bitte dort melden. Gesundheitsdaten nie per E-Mail schicken.'),
      P('Updates', 'h2'),
      P('Eine neue Version der Android-App wird einfach über die alte installiert – die Daten bleiben. Das klappt nur, weil jede Version mit demselben Signatur-Schlüssel gebaut wird. '
        'Jede Version liegt im Projektordner in einem eigenen Ordner („APK 1.0“, „APK 2.0“ …).'),
      P('Ehrliche Grenzen', 'h2'),
      liste(['Die App wurde ausführlich automatisch getestet (61 Tests) und in einem unabhängigen Prüfpaket nachgebaut. '
             'Auf einem echten Tablet müssen aber noch ausprobiert werden: Fingerabdruck, USB-Stick über OTG, Diktieren, Taschenlampe und das Update über Version 1.0.',
             'Die Texterkennung macht Fehler, besonders bei Handschrift, schlechtem Licht und Tabellen.',
             'Das medizinische Wissen ist noch nicht vollständig geprüft (Fachbegriffe und Abkürzungen folgen).']),
      Spacer(1, 8),
      P('Diese App ist ein persönliches Hilfsmittel und kein Medizinprodukt. Alle Angaben ohne Gewähr.', 'klein')]

bauen(sys.argv[1], 'Meine Gesundheit – Ausführliches Handbuch', 'Meine Gesundheit · Ausführliches Handbuch · Version 2.0 · Stand Dezember 2026', S)
