// Verschlüsselter Speicher: IndexedDB + WebCrypto (AES-GCM 256, PBKDF2-SHA256)
// Alle Inhalte liegen nur verschlüsselt im Browser-Speicher. Der Schlüssel existiert nur im Arbeitsspeicher.

const te = new TextEncoder();
const td = new TextDecoder();
export const PBKDF2_ITER = 600000;

export function b64(bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function uid() {
  const r = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(r, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deriveKey(password, salt, iterations = PBKDF2_ITER, usages = ['encrypt', 'decrypt']) {
  const base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, usages);
}
export async function encBytes(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { iv, ct };
}
export async function decBytes(key, iv, ct) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
}
export const encJSON = (key, obj) => encBytes(key, te.encode(JSON.stringify(obj)));
export const decJSON = async (key, iv, ct) => JSON.parse(td.decode(await decBytes(key, iv, ct)));

// Passwort-geschütztes Paket (für Sicherung und verschlüsselte Weitergabe)
export async function sealPackage(password, obj, kind) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const { iv, ct } = await encJSON(key, obj);
  return JSON.stringify({ app: 'meine-gesundheit', kind, v: 1, kdf: 'PBKDF2-SHA256', iter: PBKDF2_ITER,
    salt: b64(salt), iv: b64(iv), ct: b64(ct) });
}
// Automatische Sicherung (z. B. auf den USB-Stick) ohne Passwort-Abfrage: verschlüsselt mit dem Datenschlüssel,
// dazu der mit dem App-Passwort verpackte Datenschlüssel. Öffnen geht nur mit dem App-Passwort, das zum
// Zeitpunkt der Sicherung galt (nach Passwortwechsel: altes Passwort).
export async function sealWithVault(obj, kind) {
  if (!dek) throw new Error('gesperrt');
  const v = await metaGet('vault');
  const { iv, ct } = await encJSON(dek, obj);
  return JSON.stringify({ app: 'meine-gesundheit', kind, v: 2, kdf: 'PBKDF2-SHA256', iter: v.iter,
    vault: { salt: b64(v.salt), iv: b64(v.iv), wrapped: b64(v.wrapped) }, iv: b64(iv), ct: b64(ct) });
}
export async function openPackage(password, text) {
  const p = JSON.parse(text);
  if (p.app !== 'meine-gesundheit') throw new Error('Keine Datei dieser App.');
  if (p.vault) {
    let key;
    try {
      const kek = await deriveKey(password, unb64(p.vault.salt), p.iter || PBKDF2_ITER, ['wrapKey', 'unwrapKey']);
      key = await crypto.subtle.unwrapKey('raw', unb64(p.vault.wrapped), kek, { name: 'AES-GCM', iv: unb64(p.vault.iv) }, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      return { kind: p.kind, data: await decJSON(key, unb64(p.iv), unb64(p.ct)) };
    } catch (e) { throw new Error('Falsches Passwort oder beschädigte Datei. (Automatische Sicherungen öffnen sich mit dem App-Passwort, das beim Sichern galt.)'); }
  }
  const key = await deriveKey(password, unb64(p.salt), p.iter || PBKDF2_ITER);
  try {
    return { kind: p.kind, data: await decJSON(key, unb64(p.iv), unb64(p.ct)) };
  } catch (e) {
    throw new Error('Falsches Passwort oder beschädigte Datei.');
  }
}

// ---------- IndexedDB ----------
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('meine-gesundheit', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('meta');
      d.createObjectStore('items', { keyPath: 'id' });
      d.createObjectStore('blobs', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const metaGet = (k) => tx('meta', 'readonly', (s) => s.get(k));
const metaSet = (k, v) => tx('meta', 'readwrite', (s) => s.put(v, k));

// ---------- Tresor ----------
let dek = null; // Datenschlüssel, nur im Arbeitsspeicher

export async function isSetUp() { return !!(await metaGet('vault')); }
export function isUnlocked() { return !!dek; }

export async function setup(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kek = await deriveKey(password, salt, PBKDF2_ITER, ['wrapKey', 'unwrapKey']);
  const raw = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = new Uint8Array(await crypto.subtle.wrapKey('raw', raw, kek, { name: 'AES-GCM', iv }));
  await metaSet('vault', { salt, iv, wrapped, iter: PBKDF2_ITER, created: Date.now() });
  dek = await unwrapDek(password);
}
async function unwrapDek(password) {
  const v = await metaGet('vault');
  const kek = await deriveKey(password, v.salt, v.iter, ['wrapKey', 'unwrapKey']);
  return crypto.subtle.unwrapKey('raw', v.wrapped, kek, { name: 'AES-GCM', iv: v.iv },
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function unlock(password) {
  try { dek = await unwrapDek(password); return true; } catch (e) { return false; }
}
export async function changePassword(oldPw, newPw) {
  const v = await metaGet('vault');
  const oldKek = await deriveKey(oldPw, v.salt, v.iter, ['wrapKey', 'unwrapKey']);
  let raw;
  try {
    raw = await crypto.subtle.unwrapKey('raw', v.wrapped, oldKek, { name: 'AES-GCM', iv: v.iv },
      { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  } catch (e) { return false; }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kek = await deriveKey(newPw, salt, PBKDF2_ITER, ['wrapKey', 'unwrapKey']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = new Uint8Array(await crypto.subtle.wrapKey('raw', raw, kek, { name: 'AES-GCM', iv }));
  await metaSet('vault', { salt, iv, wrapped, iter: PBKDF2_ITER, created: v.created });
  return true;
}
export function lock() { dek = null; }
// Prüft ein Passwort, ohne den Zustand zu ändern (z. B. vor dem Einrichten von Fingerabdruck oder QR-Code)
export async function checkPassword(pw) { try { await unwrapDek(pw); return true; } catch (e) { return false; } }

export async function getFailCount() { return (await metaGet('fails')) || { n: 0, t: 0 }; }
export async function setFailCount(v) { return metaSet('fails', v); }

// ---------- Datensätze ----------
export async function putItem(item) {
  const { iv, ct } = await encJSON(dek, item);
  await tx('items', 'readwrite', (s) => s.put({ id: item.id, iv, ct }));
}
export async function deleteItem(id) { await tx('items', 'readwrite', (s) => s.delete(id)); }
export async function allItems() {
  const rows = await tx('items', 'readonly', (s) => s.getAll());
  const out = [];
  for (const r of rows) out.push(await decJSON(dek, r.iv, r.ct));
  return out;
}

// Bilder/Dateien: Bytes werden sofort verschlüsselt, nie unverschlüsselt gespeichert
export async function putBlob(bytes, mime) {
  const id = uid();
  const { iv, ct } = await encBytes(dek, bytes);
  const m = await encJSON(dek, { mime });
  await tx('blobs', 'readwrite', (s) => s.put({ id, iv, ct, miv: m.iv, mct: m.ct }));
  return id;
}
export async function getBlob(id) {
  const r = await tx('blobs', 'readonly', (s) => s.get(id));
  if (!r) return null;
  const bytes = await decBytes(dek, r.iv, r.ct);
  const { mime } = await decJSON(dek, r.miv, r.mct);
  return { bytes, mime };
}
// Verschlüsselte Rohdaten eines Bildes (zum Auslagern auf den Stick – bleiben verschlüsselt)
export async function getBlobRaw(id) {
  const r = await tx('blobs', 'readonly', (s) => s.get(id));
  return r ? JSON.stringify({ v: 1, iv: b64(r.iv), ct: b64(r.ct), miv: b64(r.miv), mct: b64(r.mct) }) : null;
}
export async function putBlobRaw(id, text) {
  const r = JSON.parse(text);
  const row = { id, iv: unb64(r.iv), ct: unb64(r.ct), miv: unb64(r.miv), mct: unb64(r.mct) };
  await decJSON(dek, row.miv, row.mct); // prüft, dass es zu diesem Tresor gehört
  await tx('blobs', 'readwrite', (s) => s.put(row));
}
export async function decryptBlobRaw(text) {
  const r = JSON.parse(text);
  return { bytes: await decBytes(dek, unb64(r.iv), unb64(r.ct)), mime: (await decJSON(dek, unb64(r.miv), unb64(r.mct))).mime };
}
export async function deleteBlob(id) { await tx('blobs', 'readwrite', (s) => s.delete(id)); }
export async function allBlobIds() { return tx('blobs', 'readonly', (s) => s.getAllKeys()); }

export async function wipeAll() {
  await tx('items', 'readwrite', (s) => s.clear());
  await tx('blobs', 'readwrite', (s) => s.clear());
  await tx('meta', 'readwrite', (s) => s.clear());
  dek = null;
}

// ---------- Sicherheits-Einstellungen (müssen auch im gesperrten Zustand lesbar sein, enthalten keine Gesundheitsdaten) ----------
export async function getSecurity() {
  return { intruderPhoto: true, alarm: true, wipeAfter: 0, ...((await metaGet('security')) || {}) };
}
export async function setSecurity(v) { return metaSet('security', v); }

// ---------- Eindringlings-Fotos ----------
// Beim Fehlversuch ist der Datenschlüssel nicht verfügbar. Deshalb: Hybrid-Verschlüsselung mit einem
// öffentlichen RSA-Schlüssel (darf offen liegen). Der private Schlüssel ist mit dem Datenschlüssel verschlüsselt
// und kann nur nach erfolgreichem Entsperren genutzt werden. Das Foto liegt nie unverschlüsselt im Speicher des Geräts.
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
export async function ensureIntruderKey() {
  if (!dek || (await metaGet('ikey'))) return;
  const kp = await crypto.subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['wrapKey', 'unwrapKey']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('spki', kp.publicKey));
  const priv = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
  const { iv, ct } = await encBytes(dek, priv);
  priv.fill(0);
  await metaSet('ikey', { pub, iv, ct });
}
export async function addIntruder(jpegBytes) {
  const k = await metaGet('ikey');
  if (!k) return false;
  const pub = await crypto.subtle.importKey('spki', k.pub, RSA, false, ['wrapKey']);
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const { iv, ct } = await encBytes(aes, jpegBytes);
  jpegBytes.fill(0);
  const wk = new Uint8Array(await crypto.subtle.wrapKey('raw', aes, pub, RSA));
  const list = (await metaGet('intruders')) || [];
  list.push({ t: Date.now(), wk, iv, ct });
  await metaSet('intruders', list.slice(-20));
  return true;
}
export async function intruderCount() { return ((await metaGet('intruders')) || []).length; }
export async function readIntruders() {
  const k = await metaGet('ikey');
  const list = (await metaGet('intruders')) || [];
  if (!k || !dek || !list.length) return [];
  const privBytes = await decBytes(dek, k.iv, k.ct);
  const priv = await crypto.subtle.importKey('pkcs8', privBytes, RSA, false, ['unwrapKey']);
  privBytes.fill(0);
  const out = [];
  for (const x of list) {
    try {
      const aes = await crypto.subtle.unwrapKey('raw', x.wk, priv, RSA, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      out.push({ t: x.t, bytes: await decBytes(aes, x.iv, x.ct) });
    } catch (e) { /* beschädigt */ }
  }
  return out;
}
export async function clearIntruders() { await metaSet('intruders', []); }
