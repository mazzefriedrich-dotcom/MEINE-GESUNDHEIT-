// Lädt jede Fremdbibliothek erneut von ihrer Originalquelle (npm bzw. GitHub) und vergleicht sie Byte für Byte
// mit der Datei in der App. Braucht Internet. Aufruf: node werkzeuge/fremdbibliotheken-online-pruefen.mjs
// Hinter einem Firmen-Proxy: vorher NODE_USE_ENV_PROXY=1 und HTTPS_PROXY setzen.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'quellcode/web-app');
const sha = (b) => createHash('sha256').update(b).digest('hex');

function ausTar(tar, gesucht) {
  for (let o = 0; o + 512 <= tar.length;) {
    const name = tar.subarray(o, o + 100).toString().replace(/\0.*$/s, '');
    if (!name) break;
    const prefix = tar.subarray(o + 345, o + 500).toString().replace(/\0.*$/s, '');
    const groesse = parseInt(tar.subarray(o + 124, o + 136).toString().replace(/\0.*$/s, '').trim() || '0', 8);
    const voll = prefix ? prefix + '/' + name : name;
    if (voll === gesucht) return tar.subarray(o + 512, o + 512 + groesse);
    o += 512 + Math.ceil(groesse / 512) * 512;
  }
  return null;
}

const liste = JSON.parse(readFileSync(path.join(ROOT, 'werkzeuge/fremdbibliotheken.json'), 'utf8')).dateien;
const cache = new Map();
let fehler = 0;
for (const x of liste) {
  try {
    if (!cache.has(x.quelle)) {
      const r = await fetch(x.quelle);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      cache.set(x.quelle, Buffer.from(await r.arrayBuffer()));
    }
    let original = cache.get(x.quelle);
    if (x.pfad_im_paket) original = ausTar(gunzipSync(original), x.pfad_im_paket);
    if (!original) throw new Error('Datei im Paket nicht gefunden');
    const lokal = readFileSync(path.join(WEB, x.datei));
    const gleich = sha(original) === sha(lokal);
    console.log(`${gleich ? 'GLEICH    ' : 'ABWEICHUNG'}  ${x.datei}  ⇐  ${x.paket}@${x.version}`);
    if (!gleich) fehler++;
  } catch (e) {
    console.log(`FEHLER      ${x.datei}: ${e.message}`);
    fehler++;
  }
}
console.log(fehler ? `${fehler} Datei(en) nicht bestätigt.` : 'Alle Fremdbibliotheken sind identisch mit den Originalen.');
process.exit(fehler ? 1 : 0);
