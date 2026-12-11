# Meine Gesundheit – Anleitung

Private Offline-App für Befunde, Arztbriefe, Laborwerte, Medikamente, Laufzettel und Termine.
Alle Daten bleiben verschlüsselt (AES-256) auf deinem Gerät. Die App sendet nichts ins Internet.

## Installieren auf Android (einmalig)
1. Die Adresse der App (https://…) in **Chrome** öffnen.
2. Menü ⋮ → **„App installieren“** (oder „Zum Startbildschirm hinzufügen“) → Installieren.
3. Die App erscheint mit eigenem Symbol im App-Menü und startet ohne Browserleiste.
4. Beim ersten Scannen Kamerazugriff erlauben (gilt nur für diese App).

Ab dann läuft sie komplett ohne Internet, auch im Flugmodus.
Tipp: Unter Einstellungen → Apps → Chrome → Speicher **nicht** „Daten löschen“ tippen – das würde auch die App-Daten löschen. Deshalb regelmäßig eine Sicherung machen.

## Erste Schritte
1. Passwort festlegen (in Bitwarden generieren und speichern). Ohne Passwort keine Wiederherstellung!
2. Mehr → Profil: Name, Geburtsdatum, Adresse, Diagnosen, Allergien eintragen.
3. Mehr → Meine Medikamente: Medikamente eintragen (Wechselwirkungs-Check).
4. Scannen: Fotos werden nur in der App gemacht und verschlüsselt, nicht in der Galerie gespeichert.
5. Mehr → Sicherung: regelmäßig eine verschlüsselte Sicherung exportieren.

## Funktionen
- **Scannen & Import:** Kamera in der App, Bilder, PDFs, ePA-Dokumente (PDF oder FHIR-JSON). Texterkennung offline.
- **Erklärung:** Fachbegriffe, Abkürzungen, ICD-Codes, auffällige Laborwerte, Hinweise „was beachten“, Termin-Vorschläge.
- **Laufzettel:** Vorschlag mit Fragen, Medikamenten und auffälligen Werten → PDF zum Ausdrucken.
- **Anonymisieren:** Persönliches wird durch Platzhalter ersetzt, Antworten aus dem Internet werden wieder zurückübersetzt.
- **Termine:** Erinnerungen als Kalenderdatei (.ics), wahlweise mit neutralem Titel.
- **Wissen:** Eigene Begriffe, Medikamente und Merkhinweise ergänzen, Update-Pakete (.json) importieren.
- **Sicherung:** Verschlüsselte Sicherung (.ghb) und verschlüsselt teilbare Dokumente (.ghx).
- **USB-Notfall-Paket:** Sicherung + Notfall-Viewer (notfall.html öffnet Sicherungen auch ohne App) auf Stick oder Festplatte.
- **Schutz bei Fehlversuchen:** wachsende Wartezeit, optional verschlüsseltes Foto mit der Frontkamera, Alarmton, Selbstlöschung.
- **Medikamente:** Medikationsplan scannen (Data-Matrix-Code), Tablettenplan/Reiseplan und Apotheken-Rückfrage als PDF.
- **Kontakte & Zusammenfassung:** wichtige Anlaufstellen und eine aktuelle Gesundheits-Zusammenfassung zum Ausdrucken.
- **ePA-Anleitung:** in der App unter Mehr → „Daten aus der ePA übernehmen“.

Ausführlich: Meine_Gesundheit_Handbuch.pdf

Hinweis: Die Erklärungen sind vereinfacht und ohne Gewähr. Sie ersetzen keine ärztliche Beratung.
