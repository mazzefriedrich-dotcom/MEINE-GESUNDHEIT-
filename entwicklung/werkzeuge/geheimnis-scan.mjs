// Sucht im Prüfpaket nach Dingen, die dort nicht hinein dürfen:
// Signierschlüssel, Passwortdateien, private Schlüssel, Zugangsdaten, Recovery-Keys, echte Gesundheitsdokumente.
// Aufruf: node werkzeuge/geheimnis-scan.mjs [ordner]   (Standard: Hauptordner des Prüfpakets)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const VERBOTENE_ENDUNGEN = ['.p12', '.pfx', '.jks', '.keystore', '.pem', '.key', '.der', '.crt', '.cer', '.env', '.kdbx',
  '.ghb.bak', '.sqlite', '.db', '.ldb', '.indexeddb', '.jpg', '.jpeg', '.heic', '.docx', '.doc', '.xlsx'];
const VERBOTENE_NAMEN = [/passw(or)?t/i, /password/i, /secret/i, /credential/i, /zugangsdaten/i, /recovery/i, /signatur-schluessel/i, /id_rsa/i, /\.npmrc$/i, /\.netrc$/i, /local\.properties$/i];
// Erlaubte Ausnahmen (Dateien, die nur über diese Dinge SPRECHEN): Prüfliste, Anleitungen, dieses Skript.
const ERLAUBT = [/^werkzeuge\/geheimnis-scan\.mjs$/, /\.md$/];
const INHALT = [
  [/-----BEGIN (RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/, 'privater Schlüssel'],
  [/ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/, 'GitHub-Token'],
  [/sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{40,}/, 'API-Schlüssel'],
  [/AKIA[0-9A-Z]{16}/, 'AWS-Zugangsschlüssel'],
  [/xox[abp]-[A-Za-z0-9-]{20,}/, 'Slack-Token'],
  [/storePassword|keyPassword|ks-pass\s+pass:/, 'Keystore-Passwort im Klartext'],
  [/mazze/i, 'Name/Konto des Auftraggebers'],
  [/[A-Za-z0-9._%+-]+@(gmail|googlemail|gmx|web|t-online|outlook|hotmail|yahoo|icloud)\.[a-z]+/i, 'private E-Mail-Adresse'],
  [/C:\\Users\\/i, 'persönlicher Windows-Pfad'],
];
const BINAER_OK = ['.wasm', '.traineddata', '.png', '.apk', '.pdf', '.zip'];

// Fremdbibliotheken, die byte-genau dem öffentlichen Original entsprechen (siehe fremdbibliotheken.json), werden nicht
// inhaltlich durchsucht: Sie enthalten Autoren-E-Mails in Lizenztexten und zufällige Zeichenfolgen, die wie Schlüssel aussehen.
function geprueftesOriginal(root, rel) {
  try {
    const liste = JSON.parse(readFileSync(path.join(root, 'werkzeuge/fremdbibliotheken.json'), 'utf8')).dateien;
    const x = liste.find((d) => 'quellcode/web-app/' + d.datei === rel);
    return !!x && createHash('sha256').update(readFileSync(path.join(root, rel))).digest('hex') === x.sha256;
  } catch { return false; }
}

export function scan(root) {
  const funde = [];
  const geprueft = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      const rel = path.relative(root, p).split(path.sep).join('/');
      if (rel === 'node_modules' || rel.startsWith('node_modules/') || rel === 'ergebnis' || rel === '.git') continue;
      const st = statSync(p);
      if (st.isDirectory()) { walk(p); continue; }
      geprueft.push(rel);
      const lower = name.toLowerCase();
      if (VERBOTENE_ENDUNGEN.some((e) => lower.endsWith(e))) funde.push(`${rel}: verbotener Dateityp`);
      if (!ERLAUBT.some((r) => r.test(rel)) && VERBOTENE_NAMEN.some((r) => r.test(rel))) funde.push(`${rel}: verdächtiger Dateiname`);
      if (BINAER_OK.some((e) => lower.endsWith(e))) continue;
      if (ERLAUBT.some((r) => r.test(rel)) && rel.endsWith('.mjs')) continue;
      if (geprueftesOriginal(root, rel)) continue;
      const text = readFileSync(p, 'latin1');
      for (const [re, was] of INHALT) {
        // js/about.js darf Name und E-Mail des Betreuers enthalten: sie stehen bewusst öffentlich auf der Seite „Über diese App“
        const absicht = rel.endsWith('js/about.js') && (was === 'Name/Konto des Auftraggebers' || was === 'private E-Mail-Adresse');
        if (re.test(text) && !absicht && !(rel.endsWith('.md') && was === 'Keystore-Passwort im Klartext')) funde.push(`${rel}: ${was}`);
      }
    }
  })(root);
  return { funde, geprueft };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const { funde, geprueft } = scan(root);
  console.log(`${geprueft.length} Dateien geprüft in ${root}`);
  if (funde.length) { console.log('FUNDE:'); funde.forEach((f) => console.log('  - ' + f)); process.exit(1); }
  console.log('Keine Schlüssel, Passwörter, Zugangsdaten oder persönlichen Daten gefunden.');
}
