// Statische Prüfungen am Quellcode: kein Internetzugriff, Sicherheitseinstellungen, Fremdbibliotheken, keine Geheimnisse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ROOT, WEB, ANDROID } from './_pfad.mjs';
import { scan } from '../../werkzeuge/geheimnis-scan.mjs';

const lies = (p) => readFileSync(p, 'utf8');
const eigeneDateien = [
  ...readdirSync(path.join(WEB, 'js')).map((f) => path.join(WEB, 'js', f)),
  path.join(WEB, 'index.html'), path.join(WEB, 'notfall.html'), path.join(WEB, 'sw.js'),
  path.join(ANDROID, 'android-bridge.js'),
];

test('Eigener App-Code enthält keine Internet-Adressen', () => {
  for (const f of eigeneDateien) {
    const treffer = lies(f).match(/https?:\/\/[^\s'"`)<]+/g) || [];
    assert.deepEqual(treffer, [], `${path.basename(f)} enthält Adressen: ${treffer.join(', ')}`);
  }
});

test('Eigener App-Code nutzt keine Netzwerk-Schnittstellen außer dem Laden eigener Dateien', () => {
  for (const f of eigeneDateien) {
    const s = lies(f);
    assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon|EventSource|RTCPeerConnection/.test(s), `${path.basename(f)} nutzt eine Netzwerk-Schnittstelle`);
    for (const m of s.matchAll(/fetch\(([^)]*)\)/g)) {
      if (path.basename(f) === 'sw.js' && m[1] === 'e.request') continue; // Service Worker: nur gleiche Herkunft (unten geprüft)
      if (path.basename(f) === 'android-bridge.js' && m[1] === 'href') { // nur blob:/data:-Links (lokale Downloads)
        assert.match(s, /href\.indexOf\('blob:'\) === 0 \|\| href\.indexOf\('data:'\) === 0\)\) \{[\s\S]{0,120}fetch\(href\)/);
        continue;
      }
      assert.match(m[1], /^'[a-z0-9_.-]+\.html'$/, `${path.basename(f)}: unerwarteter fetch(${m[1]})`);
    }
  }
});

test('Content-Security-Policy erlaubt nur eigene Dateien', () => {
  const csp = (f) => (lies(path.join(WEB, f)).match(/Content-Security-Policy" content="([^"]+)"/) || [])[1];
  const a = csp('index.html');
  assert.ok(a, 'index.html hat keine CSP');
  assert.match(a, /default-src 'self'/);
  assert.match(a, /connect-src 'self' blob: data:/);
  assert.ok(!/https?:|\*/.test(a), 'CSP erlaubt fremde Server');
  assert.ok(!/'unsafe-eval'/.test(a), 'CSP erlaubt eval');
  const n = csp('notfall.html');
  assert.match(n, /default-src 'none'/);
  assert.ok(!/connect-src/.test(n), 'Notfall-Viewer darf keine Verbindungen aufbauen');
});

test('Service Worker lädt nur Dateien der eigenen Herkunft und alle gelisteten Dateien existieren', () => {
  const sw = lies(path.join(WEB, 'sw.js'));
  assert.match(sw, /url\.origin !== location\.origin/);
  const liste = JSON.parse('[' + sw.match(/const FILES = \[([\s\S]*?)\];/)[1].replace(/'/g, '"').replace(/,\s*$/, '') + ']');
  for (const f of liste) if (f !== './') assert.ok(existsSync(path.join(WEB, f)), `fehlt: ${f}`);
});

test('PDF-Leser läuft mit abgeschaltetem eval (Schutz gegen CVE-2024-4367)', () => {
  const s = lies(path.join(WEB, 'js/importers.js'));
  const aufrufe = s.match(/getDocument\(\{[^}]*\}/g) || [];
  assert.ok(aufrufe.length > 0);
  for (const a of aufrufe) assert.match(a, /\.\.\.PDF_OPTS/);
  const opts = s.match(/const PDF_OPTS = \{[^}]*\}/)[0];
  assert.match(opts, /isEvalSupported: false/);
  assert.match(opts, /enableScripting: false/);
});

test('Android: keine Internet-Berechtigung, keine Sicherung in die Cloud', () => {
  const m = lies(path.join(ANDROID, 'AndroidManifest.xml')).replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!/android\.permission\.INTERNET/.test(m), 'INTERNET-Berechtigung gefunden');
  assert.ok(!/ACCESS_NETWORK_STATE|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|READ_CONTACTS|ACCESS_FINE_LOCATION/.test(m));
  const perms = [...m.matchAll(/uses-permission android:name="([^"]+)"/g)].map((x) => x[1]).sort();
  assert.deepEqual(perms, ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.USE_BIOMETRIC', 'android.permission.VIBRATE']);
  assert.match(m, /android:allowBackup="false"/);
  assert.match(m, /android:usesCleartextTraffic="false"/);
  assert.match(m, /android:exported="false"/, 'Datei-Provider muss nicht-exportiert sein');
  const regeln = lies(path.join(ANDROID, 'res/xml/data_extraction_rules.xml'));
  assert.match(regeln, /<cloud-backup>[\s\S]*domain="root"[\s\S]*<\/cloud-backup>/);
});

test('Android: WebView-Einstellungen sind restriktiv', () => {
  const j = lies(path.join(ANDROID, 'src/de/meinegesundheit/app/MainActivity.java'));
  for (const muss of ['FLAG_SECURE', 'setWebContentsDebuggingEnabled(false)', 'setAllowFileAccess(false)',
    'setAllowFileAccessFromFileURLs(false)', 'setAllowUniversalAccessFromFileURLs(false)', 'MIXED_CONTENT_NEVER_ALLOW',
    'setStatusCodeAndReasonPhrase(403, "Blocked")']) {
    assert.ok(j.includes(muss), `fehlt: ${muss}`);
  }
});

test('Fremdbibliotheken sind byte-genau die angegebenen Originalversionen', () => {
  const liste = JSON.parse(lies(path.join(ROOT, 'werkzeuge/fremdbibliotheken.json'))).dateien;
  const vorhanden = [...readdirSync(path.join(WEB, 'lib'), { recursive: true }).filter((f) => /\./.test(f)).map((f) => 'lib/' + f.split(path.sep).join('/')), 'lang/deu.traineddata'];
  assert.deepEqual(vorhanden.sort(), liste.map((x) => x.datei).sort(), 'Liste der Fremdbibliotheken ist unvollständig');
  for (const x of liste) {
    const h = createHash('sha256').update(readFileSync(path.join(WEB, x.datei))).digest('hex');
    assert.equal(h, x.sha256, `${x.datei} weicht ab`);
  }
});

test('Prüfpaket enthält keine Schlüssel, Passwörter, Zugangsdaten oder persönlichen Daten', () => {
  const { funde } = scan(ROOT);
  assert.deepEqual(funde, []);
});

test('Alle App-Module sind syntaktisch gültig', async () => {
  const { spawnSync } = await import('node:child_process');
  for (const f of readdirSync(path.join(WEB, 'js')).filter((x) => x.endsWith('.js'))) {
    const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(path.join(WEB, 'js', f)), encoding: 'utf8' });
    assert.equal(r.status, 0, `${f}: ${r.stderr}`);
  }
});
