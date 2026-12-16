# 07_Android-App_installieren.pdf für Version 2.0
# Aufruf: python3 installation.py <ausgabe.pdf> <sha256-der-apk>
import sys
from pdfstil import *
sha = sys.argv[2]
S = [P('Meine Gesundheit', 'titel'), P('Android-App installieren · Version 2.0 · Datei: MeineGesundheit-2.0.apk (Ordner „APK 2.0“)', 'unter'),
     P('Die Android-App ist dieselbe App wie die Web-App, nur fest eingebaut. Sie läuft komplett ohne Internet: Sie hat keine Internet-Berechtigung, '
       'Android lässt sie gar nicht ins Netz. Sie fragt nur nach dem, was sie wirklich braucht:'),
     tabelle(['Berechtigung', 'Wofür', 'Wann gefragt'], [
         ['Kamera', 'Scannen, Passwort-Karte lesen, optionales Foto bei Fehlversuchen', 'beim ersten Scan'],
         ['Mikrofon', 'Notizen diktieren (nur Offline-Spracherkennung)', 'beim ersten Diktat'],
         ['Fingerabdruck', 'Entsperren mit dem Finger', 'beim Einschalten in der App'],
         ['Vibration', 'kurze Bestätigung beim Auslösen', 'nie (keine Abfrage nötig)'],
     ], [32, 92, 50]),
     kasten('<b>Wichtig vorab:</b> Deinstallieren löscht alle Daten der App. Vor dem Deinstallieren, vor einem Gerätewechsel und regelmäßig '
            'eine verschlüsselte Sicherung auf den USB-Stick machen (Mehr → Sicherung &amp; Austausch).', True),
     P('1. Neu installieren (Gerät hat die App noch nicht)', 'h1'),
     liste(['Die Datei <b>MeineGesundheit-2.0.apk</b> aus dem Ordner „APK 2.0“ auf einen USB-Stick kopieren.',
            'Stick mit OTG-Adapter ans Tablet stecken. Die App „Dateien“ (oder „Eigene Dateien“) öffnen und den Stick auswählen.',
            'Die APK-Datei antippen.',
            'Android meldet, dass Installationen aus dieser Quelle blockiert sind: „Einstellungen“ antippen und „Dieser Quelle vertrauen“ bzw. „Unbekannte Apps installieren“ für die Dateien-App einschalten. Zurück gehen.',
            '„Installieren“ antippen.',
            'Falls Google Play Protect warnt („App nicht bekannt“): „Details“ bzw. „Mehr“ → „Trotzdem installieren“. Die Frage, ob die App zur Prüfung an Google geschickt werden soll, kannst du ablehnen. Es würde nur die App geschickt, nie deine Daten.',
            'Danach „Unbekannte Apps installieren“ für die Dateien-App wieder ausschalten.'], True),
     P('Benötigt Android 8 oder neuer (Fingerabdruck ab Android 11). Die App nutzt die Systemkomponente „Android System WebView“; '
       'sie sollte über den Play Store aktuell gehalten werden.', 'klein'),
     P('2. Update von Version 1.0', 'h1'),
     P('Version 2.0 wird einfach <b>über</b> Version 1.0 installiert – genauso wie oben, ohne vorher zu deinstallieren. Android behält die Daten, '
       'weil beide Versionen mit demselben Signatur-Schlüssel gebaut sind. Trotzdem vorher eine Sicherung machen, sicher ist sicher. '
       'Nach dem Update öffnest du die App wie gewohnt mit deinem Passwort.'),
     P('3. Erster Start', 'h1'),
     liste(['Kleeblatt-Symbol „Meine Gesundheit“ antippen.',
            'Tresor anlegen: Passwort festlegen, am besten 5–6 zufällige Wörter. Auf Papier schreiben und an zwei getrennten Orten aufbewahren.',
            'Mehr → Profil &amp; Vorerkrankungen ausfüllen.',
            'Mehr → Sicherheit &amp; Einstellungen → „Entsperren ohne langes Tippen“: Fingerabdruck einschalten und Passwort-Karte drucken.',
            'Mehr → Sicherung &amp; Austausch → USB-Stick wählen und „automatisch sichern“ einschalten.']),
     P('4. Daten übernehmen (aus der Web-App oder von einem anderen Gerät)', 'h1'),
     liste(['Auf dem alten Gerät: Mehr → Sicherung &amp; Austausch → „Sicherung exportieren“ oder „Jetzt auf Stick sichern“.',
            'Auf dem neuen Gerät: Mehr → Sicherung &amp; Austausch → „Datei öffnen“ → die Sicherung (.ghb) wählen → Passwort der Sicherung eingeben.',
            '„Ersetzen“ für ein leeres Gerät, „Zusammenführen“, wenn beide Geräte weiter benutzt werden.',
            'Prüfen, ob alles da ist. Erst dann, falls gewünscht, die Web-App in Chrome entfernen.'], True),
     P('5. Speichern, Teilen, USB-Stick', 'h1'),
     liste(['Gibt die App eine Datei aus (PDF, Kalenderdatei, Sicherung), fragt Android: <b>Speichern unter</b> (Ort selbst wählen, am zuverlässigsten), '
            '<b>Mit App öffnen</b> (PDF-Anzeige, Kalender) oder <b>Teilen</b>. PDFs und Kalenderdateien sind unverschlüsselt, nur .ghb-Sicherungen sind verschlüsselt.',
            'Der gekoppelte USB-Stick: Die App merkt sich den gewählten Ordner und darf nur dort lesen und schreiben. Ist der Stick nicht eingesteckt, sichert sie einfach nicht und versucht es beim nächsten Entsperren wieder.']),
     P('6. Was die App zum Schutz tut', 'h1'),
     liste(['Keine Internet-Berechtigung; zusätzlich blockiert die App selbst jede Adresse außer ihren eingebauten Dateien. Nachprüfbar unter Einstellungen → Apps → Meine Gesundheit → Berechtigungen.',
            'Daten mit deinem Passwort verschlüsselt (AES-256). Für den Fingerabdruck wird das Passwort mit einem Schlüssel im Sicherheitschip des Geräts verschlüsselt, der sich nur per Fingerabdruck öffnen lässt und bei neuen Fingerabdrücken ungültig wird.',
            'Diktieren nur mit der Offline-Spracherkennung des Geräts; es gibt keinen Online-Ersatz.',
            'Bildschirmfotos und -aufnahmen gesperrt, keine Vorschau in der App-Übersicht.',
            'Keine Google-Sicherung und keine Übertragung beim Gerätewechsel – Sicherung nur über deine .ghb-Dateien.',
            'Kopierter Text wird nach 60 Sekunden aus der Zwischenablage gelöscht.']),
     P('7. Künftige Updates', 'h1'),
     P('Jede neue Version liegt im Projektordner in einem eigenen Ordner („APK 1.0“, „APK 2.0“ …). Sie wird immer über die alte installiert; die Daten bleiben. '
       'Das geht nur mit demselben Signatur-Schlüssel. Geht der Schlüssel verloren, muss die App für ein Update deinstalliert werden – vorher Sicherung!'),
     P('8. Grenzen – ehrlich', 'h1'),
     liste(['Die APK wurde gebaut, signiert und automatisch getestet; ein unabhängiges Prüfpaket baut sie aus dem Quellcode identisch nach. '
            'Auf einem echten Tablet noch nicht ausprobiert sind: Fingerabdruck, USB-Stick über OTG, Diktieren, Taschenlampe/Zoom und das Update über 1.0. Bitte einmal alles durchprobieren, bevor du dich darauf verlässt.',
            '„Mit App öffnen“ für PDFs klappt nicht mit jeder PDF-App; dann „Speichern unter“ nehmen.']),
     Spacer(1, 6), P('Prüfsumme der APK 2.0 (SHA-256), falls du die Datei kontrollieren willst:', 'klein'), P(f'<font name="S">{sha}</font>', 'klein')]
bauen(sys.argv[1], 'Meine Gesundheit – Android-App installieren', 'Meine Gesundheit · Android-App installieren · Version 2.0 · Stand Dezember 2026', S)
