# Android-Hülle für „Meine Gesundheit“

- `AndroidManifest.xml`, `res/`, `src/` – native Hülle (Java, ohne Fremdbibliotheken), keine INTERNET-Berechtigung.
- `android-bridge.js` – wird beim Bau in index.html/notfall.html eingefügt (Speichern/Teilen/Zwischenablage/Drucken über Android).
- `build.sh <web-app-ordner> <keystore.p12> <passwort.txt> <ausgabe.apk>` – baut und signiert (Android SDK: platforms;android-35, build-tools;35.0.0).
- `clover.py`, `make_icons.py` – erzeugen das Kleeblatt-Symbol.
- Signatur-Schlüssel: `../signatur-schluessel/` – für Updates IMMER denselben Schlüssel verwenden.
