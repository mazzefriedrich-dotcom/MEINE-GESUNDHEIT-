// USB-Stick / externe Festplatte als Ablage: automatische Sicherungen und ausgelagerte große Scans.
// Android-App: Ordner wird über Android gewählt (Dateizugriff, keine Speicher-Berechtigung nötig).
// PC (Chrome/Edge): Ordnerzugriff des Browsers. Alles, was hier landet, ist verschlüsselt.
import { b64, unb64 } from './store.js';

const A = () => (window.MGAndroid && window.MGAndroid.stickName ? window.MGAndroid : null);

function idb(op, val) {
  return new Promise((res) => {
    const r = indexedDB.open('meine-gesundheit-handles', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => {
      const t = r.result.transaction('h', op === 'get' ? 'readonly' : 'readwrite');
      const st = t.objectStore('h');
      const q = op === 'get' ? st.get('stickDir') : st.put(val, 'stickDir');
      q.onsuccess = () => res(q.result); q.onerror = () => res(null);
    };
    r.onerror = () => res(null);
  });
}
async function pcDir(ask) {
  let dir = await idb('get');
  if (dir) {
    const perm = await dir.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      if (!ask || (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return null;
    }
    try { for await (const _ of dir.keys()) break; } catch (e) { return null; } // Stick abgezogen?
  }
  return dir || null;
}

export const supported = () => !!A() || !!window.showDirectoryPicker;

export async function choose() {
  if (A()) {
    return new Promise((ok) => { window.MGStickChosen = (name) => { window.MGStickChosen = null; ok(name || null); }; A().stickChoose(); });
  }
  const dir = await window.showDirectoryPicker({ id: 'mg-stick', mode: 'readwrite' });
  await idb('put', dir);
  return dir.name;
}
// Name des gewählten Ordners, wenn er gerade erreichbar ist (Stick eingesteckt), sonst null
export async function name(ask = false) {
  if (A()) return A().stickName() || null;
  if (!window.showDirectoryPicker) return null;
  const d = await pcDir(ask);
  return d ? d.name : null;
}
export async function configured() {
  if (A()) return !!A().stickConfigured();
  return !!(await idb('get'));
}
export async function forget() { if (A()) A().stickForget(); else await idb('put', null); }

export async function write(fileName, data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  if (A()) {
    const id = 'stick' + Date.now() + Math.random().toString(36).slice(2);
    A().begin(id, fileName, 'application/octet-stream');
    const CH = 384 * 1024;
    for (let i = 0; i < bytes.length; i += CH) A().append(id, b64(bytes.subarray(i, i + CH)));
    if (!A().stickWrite(id, fileName)) throw new Error('Schreiben auf den Stick fehlgeschlagen (abgezogen oder voll?).');
    return;
  }
  const dir = await pcDir(true);
  if (!dir) throw new Error('Stick/Ordner nicht erreichbar.');
  const fh = await dir.getFileHandle(fileName, { create: true });
  const w = await fh.createWritable(); await w.write(bytes); await w.close();
}
export async function read(fileName) {
  if (A()) { const s = A().stickRead(fileName); return s == null ? null : unb64(s); }
  const dir = await pcDir(true);
  if (!dir) return null;
  try { return new Uint8Array(await (await (await dir.getFileHandle(fileName)).getFile()).arrayBuffer()); } catch (e) { return null; }
}
export async function list() {
  if (A()) { try { return JSON.parse(A().stickList() || '[]'); } catch (e) { return []; } }
  const dir = await pcDir(false);
  if (!dir) return [];
  const out = [];
  for await (const [n, hd] of dir.entries()) if (hd.kind === 'file') { const f = await hd.getFile(); out.push({ name: n, size: f.size, modified: f.lastModified }); }
  return out;
}
export async function remove(fileName) {
  if (A()) return A().stickDelete(fileName);
  const dir = await pcDir(true);
  if (dir) await dir.removeEntry(fileName).catch(() => {});
  return true;
}
