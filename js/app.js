import * as S from './store.js';
import { analyze, setPatient, labRange, buildKB, detectCategory, detectLetterDate, detectSender, detectContactInfo, findReminders, interactionsFor, findMeds, parseMedPlan, parseSchedule } from './analyze.js';
import { LABS, KB_VERSION } from './knowledge.js';
import { anonymize, deanonymize, DETECTORS, countPlaceholders } from './anon.js';
import { buildICS } from './ics.js';
import * as Stick from './stick.js';
import { VERIFIED } from './verified.js';
import { ABOUT } from './about.js';
import { ocrImage, prepareImage, pdfToText, fhirToDocs, renderPdfPages, stopOcr, decodeDataMatrix, parseBMP, bmpToText } from './importers.js';
import { laufzettelPDF, reportPDF, medPlanPDF, pharmacyPDF, contactsPDF, labTrendPDF, summaryPDF, passwordQrPDF, emergencyCardPDF, rescuePagePDF } from './pdfgen.js';

// ---------------- Hilfsfunktionen ----------------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const today = () => new Date().toISOString().slice(0, 10);
const de = (iso) => iso ? iso.split('-').reverse().join('.') : '';
const CATS = ['Arztbrief', 'Befund', 'Labor', 'Bildgebung', 'Medikation', 'ePA', 'Notiz', 'Recherche', 'Sonstiges'];
function toast(msg, ms = 2600) {
  const t = h('div', { class: 'toast' }, msg); document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function shareOrDownload(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  download(blob, name);
}
function pickFile(accept, multiple = false) {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept, multiple });
    i.onchange = () => res([...i.files]);
    i.click();
  });
}
async function readBytes(file) { return new Uint8Array(await file.arrayBuffer()); }
function modal(title, body, actions = []) {
  return new Promise((resolve) => {
    const close = (v) => { bg.remove(); resolve(v); };
    const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(null); } },
      h('div', { class: 'modal' }, h('h3', {}, title), body,
        h('div', { class: 'row end' }, h('button', { class: 'ghost', onclick: () => close(null) }, 'Abbrechen'),
          ...actions.map((a) => h('button', { class: a.cls || 'primary', onclick: async () => { const v = await a.fn(); if (v !== false) close(v ?? true); } }, a.label)))));
    document.body.append(bg);
    const f = bg.querySelector('input,textarea,select'); if (f) setTimeout(() => f.focus(), 50);
  });
}
async function askPassword(title, hint, confirm = false) {
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Passwort' });
  const p2 = confirm ? h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Passwort wiederholen' }) : null;
  const err = h('p', { class: 'err' });
  const r = await modal(title, h('div', {}, h('p', { class: 'muted' }, hint), p1, p2, err), [{ label: 'OK', fn: () => {
    if (confirm && p1.value.length < 10) { err.textContent = 'Mindestens 10 Zeichen.'; return false; }
    if (!p1.value) { err.textContent = 'Bitte Passwort eingeben.'; return false; }
    if (confirm && p1.value !== p2.value) { err.textContent = 'Passwörter stimmen nicht überein.'; return false; }
    return p1.value;
  } }]);
  return r || null;
}
const confirmBox = (title, text, label = 'Ja', cls = 'danger') => modal(title, h('p', {}, text), [{ label, cls, fn: () => true }]);

// ---------------- Zustand ----------------
let items = [];
let view = 'docs';
let viewArg = null;
let kb = buildKB([]);
const ocrJobs = new Map();
const byType = (t) => items.filter((i) => i.type === t);
// Abgesetzte Medikamente (Feld until in der Vergangenheit) bleiben im Verlauf, zählen aber nirgends mehr als aktuell
const isActiveMed = (m, day = today()) => !m.until || m.until > day;
const activeMeds = () => byType('med').filter((m) => isActiveMed(m));
const getItem = (id) => items.find((i) => i.id === id);
const profile = () => getItem('profile') || { id: 'profile', type: 'profile' };
const settings = () => getItem('settings') || { id: 'settings', type: 'settings', autolock: 5, lockOnHide: true, neutralIcs: true };
// Bild/Datei laden – liegt es ausgelagert auf dem Stick, von dort (bleibt verschlüsselt bis hier)
async function loadBlob(b) {
  const x = await S.getBlob(b.id);
  if (x || !b.onStick) return x;
  const raw = await Stick.read(b.onStick).catch(() => null);
  return raw ? S.decryptBlobRaw(new TextDecoder().decode(raw)) : null;
}
async function save(item) {
  item.updatedAt = Date.now();
  if (item.id === 'profile') setPatient(item);
  await S.putItem(item);
  const i = items.findIndex((x) => x.id === item.id);
  if (i >= 0) items[i] = item; else items.push(item);
  if (item.type === 'kb') kb = buildKB(byType('kb'));
}
async function remove(item) {
  for (const b of item.blobs || []) { await S.deleteBlob(b.id); if (b.onStick) Stick.remove(b.onStick).catch(() => {}); }
  await S.deleteItem(item.id);
  items = items.filter((x) => x.id !== item.id);
  // Merken, dass gelöscht wurde – damit beim Zusammenführen zweier Geräte nichts zurückkommt
  if (!['tombstones', 'settings', 'profile'].includes(item.id) && !item.id.startsWith('_')) {
    const t = getItem('tombstones') || { id: 'tombstones', type: 'tombstones', ids: {} };
    t.ids[item.id] = Date.now();
    for (const [k, v] of Object.entries(t.ids)) if (Date.now() - v > 3 * 365 * 86400000) delete t.ids[k];
    await save(t);
  }
  if (item.type === 'kb') kb = buildKB(byType('kb'));
}
function go(v, arg = null) { view = v; viewArg = arg; render(); window.scrollTo(0, 0); }

// ---------------- Sperre ----------------
let lastActivity = Date.now();
let hiddenAt = 0;
function lockNow() { S.lock(); stopCamera(); items = []; location.reload(); }
['click', 'keydown', 'touchstart', 'scroll'].forEach((e) => addEventListener(e, () => { lastActivity = Date.now(); }, { passive: true }));
setInterval(() => {
  if (!S.isUnlocked() || ocrJobs.size) return;
  const m = settings().autolock || 5;
  if (Date.now() - lastActivity > m * 60000) lockNow();
}, 15000);
// Sichtschutz: Inhalt verschwimmt, sobald die App verlassen wird (auch in der App-Übersicht)
const cover = (on) => document.body.classList.toggle('cover', on);
addEventListener('blur', () => { if (S.isUnlocked() && !stream) cover(true); });
addEventListener('focus', () => cover(false));
addEventListener('pagehide', () => cover(true));
addEventListener('pageshow', () => cover(false));
// Zwischenablage nach 60 Sekunden leeren
let clipTimer;
async function copyText(t) {
  await navigator.clipboard.writeText(t);
  clearTimeout(clipTimer);
  clipTimer = setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 60000);
}
document.addEventListener('visibilitychange', () => {
  cover(document.hidden);
  if (!S.isUnlocked()) return;
  if (document.hidden) hiddenAt = Date.now();
  else if (settings().lockOnHide && hiddenAt && Date.now() - hiddenAt > 60000 && !ocrJobs.size) lockNow();
});

async function lockScreen() {
  const app = $('#app'); app.innerHTML = '';
  const setup = !(await S.isSetUp());
  const user = h('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'Meine Gesundheit', class: 'hidden-user', 'aria-hidden': 'true', tabindex: '-1' });
  const pw = h('input', { type: 'password', name: 'password', id: 'pw', autocomplete: setup ? 'new-password' : 'current-password', placeholder: 'Passwort', required: true });
  const pw2 = setup ? h('input', { type: 'password', name: 'password2', autocomplete: 'new-password', placeholder: 'Passwort wiederholen' }) : null;
  const msg = h('p', { class: 'err' });
  const btn = h('button', { class: 'primary big', type: 'submit' }, setup ? 'Tresor anlegen' : 'Entsperren');
  // Ohne Tippen: Fingerabdruck (Android-App) oder ausgedruckte Passwort-Karte
  const quick = h('div', { class: 'quick-unlock' });
  const submitWith = (p) => { pw.value = p; form.requestSubmit(); };
  if (!setup) {
    const sec = await S.getSecurity();
    const b = bio();
    if (b && b.bioAvailable() === 'ok' && b.bioEnrolled()) {
      const go = async () => { const r = await bioCall('bioUnlock'); if (r.res) submitWith(r.res); else if (r.err) msg.textContent = r.err; };
      quick.append(h('button', { type: 'button', class: 'big', onclick: go }, '👆 Mit Fingerabdruck entsperren'));
      setTimeout(go, 400);
    }
    if (sec.qrUnlock) quick.append(h('button', { type: 'button', class: 'big', onclick: () => scanPasswordQr(submitWith) }, '🔑 Mit Passwort-Karte (QR) entsperren'));
  }
  const form = h('form', { class: 'lock-card', autocomplete: 'on', onsubmit: async (e) => {
    e.preventDefault(); msg.textContent = '';
    if (setup) {
      if (pw.value.length < 10) { msg.textContent = 'Bitte mindestens 10 Zeichen verwenden. Gut merkbar und sicher: 5–6 zufällige Wörter, z. B. „Tulpe Fahrrad Wolke Senf Brücke“.'; return; }
      if (pw.value !== pw2.value) { msg.textContent = 'Die Passwörter stimmen nicht überein.'; return; }
      btn.disabled = true; btn.textContent = 'Verschlüssele …';
      await S.setup(pw.value);
      try { await navigator.storage?.persist?.(); } catch (e) {}
      await afterUnlock();
    } else {
      const f = await S.getFailCount();
      const wait = lockoutMs(f.n) - (Date.now() - f.t);
      if (wait > 0) { msg.textContent = `Zu viele Fehlversuche. Bitte ${Math.ceil(wait / 1000)} Sekunden warten.`; return; }
      btn.disabled = true; btn.textContent = 'Prüfe …';
      if (await S.unlock(pw.value)) { await S.setFailCount({ n: 0, t: 0 }); await afterUnlock(f.n); }
      else {
        const n = f.n + 1;
        await S.setFailCount({ n, t: Date.now() });
        const sec = await S.getSecurity();
        if (sec.wipeAfter && n >= sec.wipeAfter) { await S.wipeAll(); sessionStorage.setItem('wiped', '1'); location.reload(); return; }
        if (sec.alarm && n >= 3) playAlarm();
        if (sec.intruderPhoto && n >= 2) captureIntruder();
        let t = 'Falsches Passwort.';
        if (lockoutMs(n) > 0) t += ` Nächster Versuch in ${Math.ceil(lockoutMs(n) / 1000)} Sekunden.`;
        if (sec.wipeAfter) t += ` Noch ${sec.wipeAfter - n} Versuch(e) bis zur Selbstlöschung!`;
        msg.textContent = t; btn.disabled = false; btn.textContent = 'Entsperren'; pw.value = ''; pw.focus();
      }
    }
  } },
  h('div', { class: 'logo' }, h('img', { src: 'icons/icon-192.png', alt: '' })),
  h('h1', {}, 'Meine Gesundheit'),
  h('p', { class: 'muted' }, setup
    ? 'Lege ein starkes Passwort fest. Damit werden alle Daten auf diesem Gerät verschlüsselt. Tipp: 5–6 zufällige Wörter. Auf Papier aufschreiben und an zwei getrennten Orten aufbewahren. Ohne das Passwort sind die Daten nicht wiederherstellbar.'
    : 'Deine Daten sind verschlüsselt. Bitte entsperren.'),
  user, pw, pw2, btn, msg, quick,
  h('p', { class: 'tiny muted' }, '100 % offline · AES-256-Verschlüsselung · keine Cloud, kein Tracking'),
  h('button', { type: 'button', class: 'linkbtn tiny', onclick: () => modal('🍀 Über diese App', aboutPublic(), [{ label: 'Schließen', fn: () => true }]) }, 'Über diese App'));
  if (sessionStorage.getItem('wiped')) { sessionStorage.removeItem('wiped'); msg.textContent = 'Nach zu vielen Fehlversuchen wurden alle Daten gelöscht.'; }
  app.append(form);
  setTimeout(() => pw.focus(), 100);
}

async function afterUnlock(failsBefore = 0) {
  items = await S.allItems();
  setPatient(profile());
  kb = buildKB(byType('kb'));
  lastActivity = Date.now();
  go('docs');
  S.ensureIntruderKey().catch(() => {});
  setTimeout(() => autoStickBackup().catch(() => {}), 1500);
  const shots = await S.readIntruders().catch(() => []);
  if (failsBefore || shots.length) {
    const urls = [];
    await modal('⚠️ Fehlgeschlagene Entsperrversuche', h('div', {},
      h('p', {}, failsBefore ? `Seit der letzten Anmeldung gab es ${failsBefore} falsche Passworteingabe(n).` : 'Es gibt gespeicherte Fotos von Fehlversuchen.'),
      shots.map((x) => { const u = URL.createObjectURL(new Blob([x.bytes], { type: 'image/jpeg' })); urls.push(u); return h('figure', {}, h('img', { src: u, class: 'page' }), h('figcaption', { class: 'small muted' }, new Date(x.t).toLocaleString('de-DE'))); }),
      shots.length ? h('p', { class: 'small muted' }, 'Die Fotos wurden verschlüsselt gespeichert und sind nur nach dem Entsperren sichtbar.') : null),
    shots.length ? [{ label: 'Fotos löschen', cls: 'danger', fn: async () => { await S.clearIntruders(); return true; } }] : []);
    urls.forEach((u) => URL.revokeObjectURL(u));
  }
}

// ---------------- Schutz bei Fehlversuchen ----------------
function lockoutMs(n) { return n >= 3 ? Math.min(900, 15 * 2 ** (n - 3)) * 1000 : 0; }
async function captureIntruder() {
  try {
    const perm = await navigator.permissions?.query({ name: 'camera' }).catch(() => null);
    if (!perm || perm.state !== 'granted') return; // niemals nachfragen – nur wenn bereits erlaubt
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 } }, audio: false });
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st;
    await v.play(); await new Promise((r) => setTimeout(r, 900));
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    st.getTracks().forEach((t) => t.stop()); v.srcObject = null;
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    c.width = c.height = 0;
    if (blob) await S.addIntruder(new Uint8Array(await blob.arrayBuffer()));
  } catch (e) { /* Kamera nicht verfügbar */ }
}
function playAlarm(seconds = 5) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = 'square'; g.gain.value = 0.9; o.connect(g); g.connect(ac.destination);
    const t0 = ac.currentTime;
    for (let i = 0; i < seconds * 2; i++) { o.frequency.setValueAtTime(1400, t0 + i / 2); o.frequency.linearRampToValueAtTime(700, t0 + i / 2 + 0.45); }
    o.start(); o.stop(t0 + seconds);
    o.onended = () => ac.close();
    navigator.vibrate?.([400, 200, 400, 200, 400, 200, 400]);
  } catch (e) {}
}

// ---------------- Rahmen ----------------
const NAV = [['docs', 'Dokumente', '📄'], ['scan', 'Scannen', '📷'], ['laufzettel', 'Laufzettel', '📝'], ['termine', 'Termine', '📅'], ['mehr', 'Mehr', '☰']];
function render() {
  const app = $('#app'); app.innerHTML = '';
  if (view === 'scan') { app.append(scannerView()); return; }
  const main = h('main', {});
  const header = h('header', {}, h('h1', {}, 'Meine Gesundheit'), h('button', { class: 'icon', title: 'Sperren', onclick: lockNow }, '🔒 Sperren'));
  const nav = h('nav', {}, NAV.map(([v, l, i]) => h('button', { class: (view === v || (v === 'docs' && view === 'doc') || (v === 'mehr' && MEHR.includes(view))) ? 'on' : '', onclick: () => go(v) }, h('span', { class: 'ni' }, i), h('span', {}, l))));
  const fn = VIEWS[view] || VIEWS.docs;
  main.append(fn(viewArg));
  app.append(header, main, nav);
}
const MEHR = ['notizblock', 'kontakte', 'epa', 'profil', 'meds', 'tagebuch', 'wissen', 'sicherung', 'einstellungen', 'recherche', 'info', 'about'];

// ---------------- Dokumente ----------------
let docFilter = { q: '', cat: '', folder: '', star: false };
const TRESOR = 'Tresor';
const allFolders = () => [...new Set([TRESOR, ...(settings().folders || []), ...byType('doc').map((d) => d.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'de'));
async function askFolderName() {
  const i = h('input', { placeholder: 'z. B. Kardiologie, Hausarzt, Uniklinik' });
  const v = await modal('Neuer Ordner', h('div', {}, i), [{ label: 'Anlegen', fn: () => i.value.trim() || false }]);
  if (!v) return '';
  const st = settings(); st.folders = [...new Set([...(st.folders || []), v])]; await save(st);
  return v;
}
let docNavIds = []; // Reihenfolge der zuletzt gezeigten Liste – zum Weiterblättern im Dokument
let docSelect = null; // Set der markierten Dokumente im Auswahlmodus
const snippet = (t, n = 140) => (t || '').replace(/\s+/g, ' ').trim().slice(0, n);
// Mini-Vorschau: erstes Bild des Dokuments, erst beim Sichtbarwerden entschlüsselt
const thumbObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    thumbObserver.unobserve(e.target);
    const id = e.target.dataset.blob;
    S.getBlob(id).then(async (x) => {
      if (!x) return;
      const bmp = await createImageBitmap(new Blob([x.bytes], { type: x.mime }), { resizeWidth: 96, resizeQuality: 'low' });
      const c = h('canvas', { width: bmp.width, height: bmp.height }); c.getContext('2d').drawImage(bmp, 0, 0);
      e.target.replaceChildren(c);
    }).catch(() => {});
  }
}, { rootMargin: '200px' }) : null;
function docThumb(d) {
  const img = (d.blobs || []).find((b) => (b.mime || '').startsWith('image/'));
  if (img && thumbObserver) { const el = h('div', { class: 'dthumb', 'data-blob': img.id }, '🖼'); setTimeout(() => thumbObserver.observe(el), 0); return el; }
  return h('div', { class: 'dthumb' }, (d.blobs || []).some((b) => (b.mime || '').includes('pdf')) ? '📄' : d.category === 'Notiz' ? '✍️' : '📃');
}
function docsView() {
  const docs = byType('doc').sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
  const list = h('div', { class: 'list' });
  const bulk = h('div', { class: 'bulkbar' });
  const drawBulk = () => {
    bulk.innerHTML = '';
    if (!docSelect) return;
    const sel = docs.filter((d) => docSelect.has(d.id));
    bulk.append(h('strong', {}, `${sel.length} markiert`),
      h('button', { class: 'small', disabled: !sel.length, onclick: async () => {
        let f = await modal('In Ordner verschieben', h('select', { id: 'mvsel' }, h('option', { value: '' }, '– kein Ordner –'), allFolders().map((x) => h('option', { value: x }, x)), h('option', { value: '_new' }, '+ Neuer Ordner …')), [{ label: 'Verschieben', fn: () => $('#mvsel').value || '_none' }]);
        if (!f) return; if (f === '_new') { f = await askFolderName(); if (!f) return; } if (f === '_none') f = '';
        for (const d of sel) { d.folder = f; await save(d); }
        docSelect = null; toast(`${sel.length} Dokument(e) verschoben.`); render();
      } }, '🗂 Verschieben'),
      h('button', { class: 'small', disabled: !sel.length, onclick: () => shareSealed(sel) }, '🔐 Teilen'),
      h('button', { class: 'small danger', disabled: !sel.length, onclick: async () => {
        if (!(await confirmBox(`${sel.length} Dokument(e) löschen?`, 'Die markierten Dokumente und alle ihre Seiten werden endgültig gelöscht.', 'Löschen'))) return;
        for (const d of sel) await remove(d);
        docSelect = null; render();
      } }, '🗑 Löschen'),
      h('button', { class: 'small ghost', onclick: () => { docSelect = null; render(); } }, 'Fertig'));
  };
  const draw = () => {
    list.innerHTML = '';
    const q = docFilter.q.toLowerCase();
    const shown = docs.filter((d) => (!docFilter.cat || d.category === docFilter.cat) && (!docFilter.star || d.starred) && (!docFilter.folder || (docFilter.folder === '_none' ? !d.folder : d.folder === docFilter.folder)) && (!q || `${d.title} ${d.doctor} ${d.text} ${(d.tags || []).join(' ')}`.toLowerCase().includes(q)));
    docNavIds = shown.map((d) => d.id);
    if (!shown.length) list.append(h('div', { class: 'empty' }, docs.length ? 'Nichts gefunden.' : 'Noch keine Dokumente. Scanne einen Befund oder importiere eine Datei.'));
    for (const d of shown) {
      const a = d._ab ?? (d._ab = analyze(d.text || '', kb).abnormal.length);
      const open = () => { if (docSelect) { docSelect.has(d.id) ? docSelect.delete(d.id) : docSelect.add(d.id); draw(); drawBulk(); } else go('doc', d.id); };
      list.append(h('div', { class: 'card doc drow' + (docSelect?.has(d.id) ? ' selected' : ''), role: 'button', tabindex: '0', onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); } },
        docSelect ? h('input', { type: 'checkbox', checked: docSelect.has(d.id), 'aria-label': 'markieren', onclick: (e) => { e.stopPropagation(); open(); } }) : docThumb(d),
        h('div', { class: 'dmain' },
          h('div', { class: 'row between' }, h('strong', {}, d.title || 'Ohne Titel'), h('span', { class: 'chip' }, d.category || '')),
          h('div', { class: 'small muted' }, [de(d.date), d.doctor, d.folder && '🗂 ' + d.folder, d.storage && 'Original: ' + d.storage, d.needsReview && '🔍 noch prüfen'].filter(Boolean).join(' · ')),
          d.text ? h('div', { class: 'small snip' }, snippet(d.text)) : null,
          ocrJobs.has(d.id) ? h('div', { class: 'small warn' }, 'Texterkennung läuft …') : null,
          a ? h('div', { class: 'small hi' }, `${a} auffällige${a > 1 ? '' : 'r'} Wert${a > 1 ? 'e' : ''}`) : null),
        h('button', { class: 'star' + (d.starred ? ' on' : ''), title: d.starred ? 'Markierung entfernen' : 'Markieren (wichtig)', 'aria-label': 'wichtig markieren', onclick: async (e) => { e.stopPropagation(); d.starred = !d.starred; await save(d); draw(); } }, d.starred ? '★' : '☆')));
    }
  };
  draw(); drawBulk();
  const lb = settings().lastBackup;
  const due = byType('doc').length && (!lb || Date.now() - lb > 14 * 86400000);
  return h('section', {},
    due ? h('div', { class: 'note' }, lb ? `Letzte Sicherung vor ${Math.floor((Date.now() - lb) / 86400000)} Tagen. ` : 'Noch keine Sicherung erstellt. ', h('button', { class: 'small', onclick: () => go('sicherung') }, 'Jetzt sichern')) : null,
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => go('scan') }, '📷 Scannen'),
      h('button', { onclick: () => { docFilter.folder = TRESOR; render(); } }, `🔐 Tresor (${docs.filter((d) => d.folder === TRESOR).length})`),
      h('button', { onclick: importFiles }, '📁 Datei / PDF'),
      h('button', { onclick: importEpa }, '🏥 ePA / FHIR'),
      h('button', { onclick: () => go('notizblock') }, '📝 Notizblock'),
      h('button', { onclick: summaryDialog }, '🩺 Zusammenfassung')),
    h('div', { class: 'row' },
      h('input', { type: 'search', placeholder: 'Suchen …', value: docFilter.q, oninput: (e) => { docFilter.q = e.target.value; draw(); } }),
      h('select', { onchange: (e) => { docFilter.cat = e.target.value; draw(); } }, h('option', { value: '' }, 'Alle Arten'), CATS.map((c) => h('option', { value: c, selected: docFilter.cat === c }, c)))),
    h('div', { class: 'row wrap' },
      h('button', { class: 'small' + (docFilter.star ? ' primary' : ''), onclick: () => { docFilter.star = !docFilter.star; draw(); render(); } }, '★ Nur wichtige'),
      h('button', { class: 'small' + (docSelect ? ' primary' : ''), onclick: () => { docSelect = docSelect ? null : new Set(); render(); } }, docSelect ? '☑ Auswahl beenden' : '☑ Mehrere auswählen')),
    bulk,
    h('div', { class: 'row wrap folders' },
      [['', 'Alle Ordner'], ...allFolders().map((f) => [f, `🗂 ${f} (${docs.filter((d) => d.folder === f).length})`]), ['_none', 'Ohne Ordner']].map(([v, l]) => h('button', { class: 'small' + (docFilter.folder === v ? ' primary' : ''), onclick: () => { docFilter.folder = v; render(); } }, l)),
      h('button', { class: 'small ghost', onclick: async () => { if (await askFolderName()) render(); } }, '+ Ordner')),
    docFilter.folder === TRESOR ? h('div', { class: 'card' }, h('strong', {}, '🔐 Tresor für wichtige Originale'), h('p', { class: 'small muted' }, 'Für richtig eingescannte Originale (z. B. Schwerbehindertenausweis, Befreiungsausweis, Genehmigungen, Patientenverfügung, Impfpass). Die Scan-Datei (PDF/Bild vom Scanner) bleibt hier verschlüsselt gespeichert. Handy-Fotos werden dagegen nach „Geprüft“ immer gelöscht.'), h('button', { class: 'primary', onclick: () => importFiles(TRESOR) }, '📁 Scan-Datei in den Tresor laden')) : null,
    list);
}

// Titel nach Muster „Datum – Absender – Art“ (Datum = Datum des Briefs)
function autoTitle(d) { return [d.date, d.doctor || 'Absender unbekannt', d.category || 'Dokument'].join(' – '); }
async function newDoc(fields, blobs = []) {
  const d = { id: S.uid(), type: 'doc', title: 'Neues Dokument', date: today(), category: 'Befund', doctor: '', text: '', notes: [], blobs, anonMap: {}, createdAt: Date.now(), ...fields };
  await save(d);
  return d;
}
async function newNote() {
  const d = await newDoc({ title: 'Eigene Notiz', category: 'Notiz' });
  go('doc', d.id); docTab = 'text';
}

// Eine Bildseite lesen: Medikationsplan-Code (falls vorhanden) + Texterkennung. Läuft parallel zu anderen Seiten.
async function recognizePage(blob, onProgress) {
  let bmp = null, text = '';
  try { const code = await decodeDataMatrix(blob); bmp = parseBMP(code); if (bmp) text += bmpToText(bmp) + '\n\n'; } catch (e) { console.warn(e); }
  text += await ocrImage(await prepareImage(blob), onProgress);
  return { bmp, text };
}
async function runOcrForDoc(doc, sources) {
  ocrJobs.set(doc.id, 0);
  let text = '';
  let bmpFound = null;
  try {
    const n = sources.length; let fertig = 0;
    const show = (t) => { ocrJobs.set(doc.id, t); refreshIfDoc(doc.id); };
    show(n > 1 ? `0 von ${n} Seiten fertig` : 'läuft …');
    const results = await Promise.all(sources.map(async (src, i) => {
      let r;
      if (src.kind === 'pdf') r = { text: await pdfToText(src.bytes, show) };
      else r = await (src.pre || recognizePage(new Blob([src.bytes], { type: src.mime }), n === 1 ? (p) => show(`${Math.round(p * 100)} %`) : null));
      fertig++; if (n > 1) show(`${fertig} von ${n} Seiten fertig`);
      return r;
    }));
    for (const r of results) { if (r.bmp) bmpFound = r.bmp; text += r.text + '\n\n'; }
    const d = getItem(doc.id);
    if (d && bmpFound) { d.bmp = bmpFound; d.category = 'Medikation'; if (/^Scan vom/.test(d.title)) d.title = 'Medikationsplan ' + new Date().toLocaleDateString('de-DE'); }
    if (d) {
      d.text = ((d.text ? d.text + '\n\n' : '') + text.trim()).trim();
      if (!d.bmp && (d.category === 'Befund' || !d.category)) d.category = detectCategory(d.text);
      if (!d.dateEdited) { const ld = detectLetterDate(d.text, { birthDate: profile().birthDate || '', today: today() }); if (ld) d.date = ld; }
      if (!d.doctor) d.doctor = detectSender(d.text);
      if (!d.titleEdited) d.title = autoTitle(d);
      delete d._ab;
      // Gescannte Fotos erst löschen, wenn der Text geprüft wurde (Tab „Prüfen“)
      if (sources.some((s) => s.scanId)) { d.needsReview = true; docTab = 'pruefen'; }
      await save(d);
    }
  } catch (e) {
    console.error(e); toast('Texterkennung fehlgeschlagen: ' + e.message, 5000);
  } finally {
    ocrJobs.delete(doc.id); refreshIfDoc(doc.id, true);
  }
}
function refreshIfDoc(id, force) {
  const s = $('#ocr-status');
  if (s && ocrJobs.has(id)) s.textContent = 'Texterkennung: ' + ocrJobs.get(id);
  if (force && (view === 'doc' && viewArg === id || view === 'docs')) render();
}

async function importFiles(folder = '') {
  if (typeof folder !== 'string') folder = '';
  const files = await pickFile('image/*,application/pdf,.txt,.json,.ghx', true);
  for (const f of files) {
    const bytes = await readBytes(f);
    if (f.name.endsWith('.ghx')) { await importSealed(new TextDecoder().decode(bytes)); continue; }
    if (f.type === 'application/json' || f.name.endsWith('.json')) { await importFhirBytes(bytes); continue; }
    if (f.type === 'text/plain' || f.name.endsWith('.txt')) { const d = await newDoc({ title: f.name.replace(/\.txt$/, ''), text: new TextDecoder().decode(bytes) }); d.category = detectCategory(d.text); await save(d); continue; }
    const mime = f.type || (f.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    const id = await S.putBlob(bytes, mime);
    const d = await newDoc({ title: f.name.replace(/\.[^.]+$/, ''), folder, blobs: [{ id, mime, name: f.name }] });
    runOcrForDoc(d, [{ kind: mime === 'application/pdf' ? 'pdf' : 'img', bytes, mime }]);
  }
  if (files.length) {
    toast('Importiert. Tipp: Die Originaldatei kannst du jetzt aus „Downloads“ löschen – sie ist verschlüsselt in der App.', 5000);
    render();
  }
}
async function importFhirBytes(bytes) {
  let json;
  try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { toast('Keine gültige JSON-Datei.'); return; }
  if (json.app === 'meine-gesundheit') { await importSealed(JSON.stringify(json)); return; }
  if (!json.resourceType) { toast('Das ist keine FHIR-Datei (ePA-Export).'); return; }
  const { docs, attachments } = fhirToDocs(json);
  for (const d of docs) await newDoc({ ...d, date: today() });
  for (const a of attachments) {
    const b = S.unb64(a.data);
    const id = await S.putBlob(b, a.mime);
    const d = await newDoc({ title: a.title, category: 'ePA', blobs: [{ id, mime: a.mime, name: a.title }] });
    if (/pdf|image/.test(a.mime)) runOcrForDoc(d, [{ kind: a.mime.includes('pdf') ? 'pdf' : 'img', bytes: b, mime: a.mime }]);
    else if (/text/.test(a.mime)) { d.text = new TextDecoder().decode(b); await save(d); }
  }
  toast(`${docs.length + attachments.length} Einträge aus der ePA übernommen.`);
  render();
}
async function importEpa() {
  await modal('Aus der elektronischen Patientenakte (ePA) übernehmen', h('div', {},
    h('p', {}, 'Die ePA-App deiner Krankenkasse braucht Internet – diese App nicht. So bekommst du Dokumente offline hierher:'),
    h('ol', {},
      h('li', {}, 'In der ePA-App das Dokument öffnen und „Herunterladen“, „Teilen“ oder „Exportieren“ wählen (meist PDF).'),
      h('li', {}, 'Hier „Datei auswählen“ tippen und die Datei wählen. Unterstützt: PDF, Bilder, FHIR-JSON (strukturierter Export).'),
      h('li', {}, 'Danach die Originaldatei aus „Downloads“ löschen – in der App liegt sie verschlüsselt.')),
    h('p', { class: 'muted small' }, 'Gescannte PDFs ohne Text werden automatisch per Texterkennung gelesen.')),
  [{ label: 'Ausführliche Anleitung', cls: '', fn: () => { setTimeout(() => go('epa'), 0); return true; } }, { label: 'Datei auswählen', fn: async () => { setTimeout(importFiles, 0); return true; } }]);
}

function epaView() {
  const step = (n, title, ...body) => h('div', { class: 'card' }, h('strong', {}, `${n}. ${title}`), ...body);
  return h('section', {}, back(), h('h2', {}, 'Daten aus der elektronischen Patientenakte (ePA) übernehmen'),
    h('p', { class: 'muted' }, 'Die ePA wird über die App deiner Krankenkasse (z. B. „TK-Safe“, „AOK Mein Leben“, „Barmer eCare“, „DAK ePA“) geöffnet. Diese App braucht Internet – „Meine Gesundheit“ nicht. Deshalb holst du die Dokumente einmal aus der ePA-App heraus und importierst sie hier.'),
    step(1, 'ePA-App öffnen und anmelden', h('p', { class: 'small' }, 'Anmeldung meist mit Gesundheits-ID, elektronischer Gesundheitskarte (NFC) und PIN.')),
    step(2, 'Dokument auswählen', h('p', { class: 'small' }, 'Z. B. Arztbrief, Befund, Laborwerte, Medikationsliste, Impfpass. In der Dokumentenliste antippen.')),
    step(3, 'Herunterladen oder teilen', h('ul', { class: 'small' },
      h('li', {}, 'Option „Herunterladen“, „Speichern“, „Exportieren“ oder das Teilen-Symbol wählen.'),
      h('li', {}, 'Ziel: „In Downloads speichern“ bzw. „Dateien“. Nicht per Messenger oder E-Mail senden.'),
      h('li', {}, 'Format ist meist PDF. Strukturierte Daten (z. B. Medikationsliste) gibt es manchmal als FHIR/JSON – beides geht.'))),
    h('div', { class: 'card' }, h('strong', {}, 'Was sich wirklich lohnt'),
      h('ol', { class: 'small' },
        h('li', {}, 'Medikationsliste bzw. Medikationsplan: wichtigste Grundlage für Wechselwirkungs-Check, Tablettenplan und Apotheken-PDF.'),
        h('li', {}, 'Entlassbriefe aus dem Krankenhaus: enthalten Diagnosen, Operationen, Medikamente und Empfehlungen in einem.'),
        h('li', {}, 'Arztbriefe von Fachärzten: Diagnosen und weiteres Vorgehen.'),
        h('li', {}, 'Laborbefunde: für die Erklärung der Werte und den Vergleich über die Zeit.'),
        h('li', {}, 'Befunde von Röntgen, CT, MRT, Ultraschall: nur den schriftlichen Befund, nicht die Bilder.'),
        h('li', {}, 'Impfpass, Allergien und Unverträglichkeiten: wichtig für die Zusammenfassung im Notfall.')),
      h('p', { class: 'small muted' }, 'Weniger nützlich: Abrechnungsdaten, Krankschreibungen, doppelte Dokumente. Lieber wenige wichtige Dokumente als alles.')),
    step(4, 'Hier importieren', h('p', { class: 'small' }, 'Dokumente → „📁 Datei / PDF“ oder „🏥 ePA / FHIR“ tippen und die Datei wählen. Mehrere Dateien auf einmal sind möglich. Der Text wird offline gelesen (bei gescannten PDFs per Texterkennung) und verschlüsselt gespeichert.'),
      h('button', { class: 'primary', onclick: importFiles }, '📁 Datei jetzt auswählen')),
    step(5, 'Original löschen (wichtig!)', h('p', { class: 'small' }, 'Die heruntergeladene Datei liegt noch unverschlüsselt im Ordner „Downloads“. Öffne die App „Dateien“ → „Downloads“, halte die Datei gedrückt und lösche sie. Danach auch den Papierkorb der Dateien-App leeren, falls vorhanden.')),
    step(6, 'Prüfen', h('p', { class: 'small' }, 'Im Dokument unter „Text“ kontrollieren, ob alles richtig erkannt wurde, Titel, Datum und Arzt ergänzen. Unter „Erklärung“ siehst du Fachbegriffe und auffällige Werte.')),
    h('div', { class: 'note' }, 'Tipp: Wenn die ePA-App kein Herunterladen erlaubt, kannst du Seiten auch mit „📷 Scannen“ vom Bildschirm eines zweiten Geräts oder vom Ausdruck abfotografieren. Keine Screenshots machen – die landen unverschlüsselt in der Galerie.'));
}

// ---------------- Dokument-Detail ----------------
let docTab = 'erklaerung';
function docView(id) {
  const d = getItem(id);
  if (!d) return h('p', {}, 'Dokument nicht gefunden.');
  const field = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const upd = (k) => async (e) => {
    d[k] = e.target.value; delete d._ab;
    if (k === 'title') d.titleEdited = true;
    if (k === 'date') d.dateEdited = true;
    if (!d.titleEdited && ['date', 'doctor', 'category'].includes(k)) { d.title = autoTitle(d); await save(d); render(); return; }
    await save(d);
  };
  const head = h('div', { class: 'card' },
    docNavBar(d),
    field('Titel', h('input', { value: d.title, onchange: upd('title') })),
    h('div', { class: 'grid3' },
      field('Datum', h('input', { type: 'date', value: d.date, onchange: upd('date') })),
      field('Art', h('select', { onchange: upd('category') }, CATS.map((c) => h('option', { selected: d.category === c }, c)))),
      field('Arzt / Praxis', h('input', { value: d.doctor || '', onchange: upd('doctor') }))),
    field('🗂 Ordner in der App', h('select', { onchange: async (e) => { let v = e.target.value; if (v === '_new') { v = await askFolderName(); if (!v) { render(); return; } } d.folder = v; await save(d); render(); } },
      h('option', { value: '' }, '– kein Ordner –'), allFolders().map((f) => h('option', { value: f, selected: d.folder === f }, f)), h('option', { value: '_new' }, '+ Neuer Ordner …'))),
    field('📂 Ablageort des Papier-Originals', h('input', { value: d.storage || '', placeholder: 'z. B. Ordner Blau, Fach 2', onchange: upd('storage') })),
    d.needsReview && !ocrJobs.has(d.id) ? h('div', { class: 'note' }, '🔍 Bitte den erkannten Text mit dem Foto vergleichen und auf „Geprüft“ tippen.', h('button', { class: 'small primary', onclick: () => { docTab = 'pruefen'; render(); } }, 'Jetzt prüfen')) : null,
    d.scansRemoved ? h('p', { class: 'small muted' }, `${d.scansRemoved} Foto(s) nach der Prüfung gelöscht – nur der Text ist gespeichert.`) : null,
    ocrJobs.has(d.id) ? h('p', { class: 'warn', id: 'ocr-status' }, 'Texterkennung läuft … (App bitte geöffnet lassen)') : null);
  const tabs = [...(d.needsReview ? [['pruefen', '🔍 Prüfen']] : []), ['erklaerung', 'Erklärung'], ['text', 'Text'], ['seiten', `Seiten (${(d.blobs || []).length})`], ['anonym', 'Anonymisieren'], ['notizen', `Notizen (${(d.notes || []).length})`]];
  const body = h('div', {});
  const tabbar = h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: docTab === k ? 'on' : '', onclick: () => { docTab = k; render(); } }, l)));
  body.append(({ pruefen: tabReview, erklaerung: tabExplain, text: tabText, seiten: tabPages, anonym: tabAnon, notizen: tabNotes }[docTab] || tabExplain)(d));
  const actions = h('div', { class: 'row wrap' },
    h('button', { onclick: () => addPages(d) }, '📷 Seiten hinzufügen'),
    h('button', { onclick: () => shareSealed([d]) }, '🔐 Verschlüsselt exportieren'),
    h('button', { class: 'danger', onclick: async () => { if (await confirmBox('Dokument löschen?', 'Das Dokument und alle Seiten werden endgültig gelöscht.', 'Löschen')) { await remove(d); go('docs'); } } }, '🗑 Löschen'));
  const sec = h('section', {}, head, contactSuggestion(d), tabbar, body, actions);
  addSwipe(sec, (dir) => { const t = docNeighbor(d.id, dir); if (t) openNeighbor(t, dir); });
  return sec;
}
// Blättern zwischen Dokumenten: Pfeile oben oder nach links/rechts wischen (Reihenfolge wie in der Liste)
function docNeighbor(id, dir) {
  if (!docNavIds.includes(id)) docNavIds = byType('doc').sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt).map((x) => x.id);
  const i = docNavIds.indexOf(id);
  return docNavIds[i + dir] && getItem(docNavIds[i + dir]) ? docNavIds[i + dir] : null;
}
function openNeighbor(id, dir) {
  if (docTab === 'pruefen' && !getItem(id)?.needsReview) docTab = 'erklaerung';
  go('doc', id);
  const m = $('main'); if (m) { m.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); setTimeout(() => m.classList.remove('slide-l', 'slide-r'), 300); }
}
function docNavBar(d) {
  const prev = docNeighbor(d.id, -1), next = docNeighbor(d.id, 1);
  const i = docNavIds.indexOf(d.id);
  return h('div', { class: 'docnav' },
    h('button', { class: 'link', onclick: () => go('docs') }, '← Alle Dokumente'),
    h('div', { class: 'row' },
      h('button', { class: 'small', disabled: !prev, 'aria-label': 'Vorheriges Dokument', onclick: () => openNeighbor(prev, -1) }, '‹'),
      h('span', { class: 'small muted' }, `${i + 1} / ${docNavIds.length}`),
      h('button', { class: 'small', disabled: !next, 'aria-label': 'Nächstes Dokument', onclick: () => openNeighbor(next, 1) }, '›')));
}
// Waagerechtes Wischen erkennen (nicht in Eingabefeldern, nicht bei markiertem Text)
function addSwipe(el, fn) {
  let x0 = null, y0 = 0, t0 = 0;
  el.addEventListener('touchstart', (e) => {
    const t = e.target;
    if (e.touches.length !== 1 || t.closest('textarea, input, select, .tabs, .review-imgs, .noswipe')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Date.now() - t0 < 700 && Math.abs(dx) > 90 && Math.abs(dy) < Math.abs(dx) * 0.5 && !String(getSelection())) fn(dx < 0 ? 1 : -1);
  }, { passive: true });
}

// Kennzeichnung der Herkunft: geprüft / nicht bestätigt / eigener Eintrag
// Fakt (mit Quelle) und Empfehlung (vorsichtiger Rat ohne Quellenbeleg) sichtbar getrennt
const tipLine = (k) => (k && k.tip ? h('div', { class: 'small tip' }, h('span', { class: 'chip tipchip' }, '💡 Empfehlung'), ' ', k.tip, h('span', { class: 'tiny muted' }, ' – vorsichtiger Rat, nicht durch Quelle belegt')) : null);
function qb(x) {
  if (x && x.q) return h('span', { class: 'chip ok' }, '✓ Fakt, geprüft: ' + x.q);
  if (x && x.plain) return h('span', { class: 'chip', title: 'Allgemeine Abkürzung ohne medizinische Aussage.' }, 'allgemeine Abkürzung');
  if (x && x.q1) return h('span', { class: 'chip unv', title: 'Nur eine offizielle Quelle bestätigt diesen Text, eine zweite fehlt noch.' }, 'nur durch eine Quelle bestätigt: ' + x.q1);
  if (!x || !x.src || x.src === 'eingebaut') return h('span', { class: 'chip unv', title: 'Aus dem Grundwissen der App, noch nicht gegen eine offizielle Quelle geprüft.' }, 'nicht durch Quelle bestätigt');
  return h('span', { class: 'chip' }, x.src);
}
function disclaimer() {
  return h('div', { class: 'note' }, '⚠️ Automatische Offline-Erklärung, vereinfacht und ohne Gewähr. Sie ersetzt keine ärztliche Beratung. Bei Fragen oder Beschwerden bitte ärztlich abklären. Einträge mit „nicht durch Quelle bestätigt“ stammen aus dem Grundwissen der App und sind noch nicht gegen offizielle Quellen geprüft.');
}
// Absender als Kontakt vorschlagen (nur wenn noch nicht vorhanden)
function contactSuggestion(d) {
  if (!d.doctor || d.contactDismissed) return null;
  const known = byType('contact').find((c) => c.name.toLowerCase() === d.doctor.toLowerCase());
  if (known) return h('p', { class: 'small muted' }, '📇 Kontakt: ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); editContact(known); } }, known.name), known.phone ? ' · ' + known.phone : '');
  const ci = detectContactInfo(d.text);
  const role = /klinik|krankenhaus|hospital|spital/i.test(d.doctor) ? 'Krankenhaus/Klinik' : /labor|radiolog|institut/i.test(d.doctor) ? 'Labor/Radiologie' : 'Facharzt/Fachärztin';
  return h('div', { class: 'note' }, `📇 Absender „${d.doctor}“ ist noch nicht in deinen Kontakten.${ci.phone ? ' Erkannt: Tel. ' + ci.phone : ''}`,
    h('div', { class: 'row wrap' }, h('button', { class: 'small primary', onclick: () => editContact({ name: d.doctor, role, ...ci, note: 'Aus Dokument übernommen – bitte prüfen' }) }, 'Als Kontakt speichern'),
      h('button', { class: 'small ghost', onclick: async () => { d.contactDismissed = true; await save(d); render(); } }, 'Nein danke')));
}
function tabExplain(d) {
  if (!d.text?.trim()) return h('div', { class: 'empty' }, ocrJobs.has(d.id) ? 'Der Text wird gerade erkannt …' : 'Noch kein Text vorhanden. Unter „Text“ eintippen oder Seiten scannen.');
  const a = analyze(d.text, kb);
  const sec = (title, content, open = true) => content ? h('details', { class: 'card', open }, h('summary', {}, title), content) : null;
  const rem = findReminders(d.text, d.date);
  const myMeds = activeMeds().map((m) => findMeds(m.name, kb.meds)[0]).filter(Boolean);
  const inter = interactionsFor([...a.meds, ...myMeds]).filter((i) => i.between.some((n) => a.meds.some((m) => m.n === n)));
  return h('div', {},
    disclaimer(),
    (d.bmp || a.meds.length) ? h('div', { class: 'card' }, h('strong', {}, d.bmp ? '💊 Medikationsplan erkannt (Data-Matrix-Code)' : `💊 ${a.meds.length} Medikament(e) erkannt`),
      h('p', { class: 'small muted' }, 'Übernimm sie in „Meine Medikamente“ – dann gibt es Wechselwirkungs-Check, Tablettenplan, Reiseplan und Apotheken-PDF.'),
      h('button', { class: 'primary', onclick: () => importMedsFromDoc(d) }, 'In meine Medikamente übernehmen')) : null,
    h('div', { class: 'stats' },
      h('div', {}, h('b', {}, a.abnormal.length), h('span', {}, 'auffällige Werte')),
      h('div', {}, h('b', {}, a.terms.length + a.abbr.length), h('span', {}, 'Begriffe erklärt')),
      h('div', {}, h('b', {}, a.actions.length), h('span', {}, 'Hinweise'))),
    sec('🔴 Auffällige Werte', a.abnormal.length ? h('div', {}, a.abnormal.map((l) => h('div', { class: 'lab ' + l.status },
      h('div', { class: 'row between' }, h('strong', {}, l.name), h('span', {}, `${l.raw} ${l.unit} · ${l.status === 'hoch' ? '▲ hoch' : '▼ niedrig'}`)),
      h('div', { class: 'small muted' }, `Normbereich ${l.lo}–${l.hi === Infinity ? '…' : l.hi} (${l.refSrc})`, l.refSrc === 'Normbereich laut Dokument' ? null : qb(l)),
      h('div', {}, l.e), l.hint ? h('div', { class: 'small' }, l.hint) : null, tipLine(l)))) : null),
    sec('📌 Was laut Dokument zu beachten ist', a.actions.length ? h('ul', {}, a.actions.map((s) => h('li', {}, s))) : null),
    sec('📅 Mögliche Termine / Kontrollen', rem.length ? h('div', {}, rem.map((r) => h('div', { class: 'row between item' },
      h('div', {}, h('strong', {}, `${de(r.date)}${r.time ? ' ' + r.time : ''}`), h('div', { class: 'small muted' }, r.source)),
      h('button', { onclick: async () => { await save({ id: S.uid(), type: 'reminder', title: `${r.title}: ${d.title}`, date: r.date, time: r.time || '', repeat: 'none', note: r.source, docId: d.id, createdAt: Date.now() }); toast('Erinnerung angelegt (unter „Termine“).'); } }, '+ Erinnerung')))) : null),
    sec('📖 Fachbegriffe einfach erklärt', a.terms.length ? h('dl', {}, a.terms.map((t) => [h('dt', {}, t.hit || t.t, qb(t)), h('dd', {}, t.e, tipLine(t))])) : null),
    sec('🔤 Abkürzungen', a.abbr.length ? h('dl', {}, a.abbr.map((t) => [h('dt', {}, t.t, qb(t)), h('dd', {}, t.e)])) : null, false),
    sec('🏷 Diagnoseschlüssel (ICD-10)', a.icd.length ? h('dl', {}, a.icd.map((c) => [h('dt', {}, c.code, c.zusatz ? ` (${c.zusatz})` : ''), h('dd', {}, c.common || c.chapter, c.common ? h('div', { class: 'small muted' }, 'Bereich: ' + c.chapter) : null)])) : null),
    sec('💊 Erwähnte Medikamente', a.meds.length ? h('dl', {}, a.meds.map((m) => [h('dt', {}, m.n, qb(m)), h('dd', {}, h('div', {}, 'Wofür: ' + m.f), h('div', {}, 'Beachten: ' + m.b), tipLine(m))])) : null),
    sec('⚠️ Mögliche Wechselwirkungen (auch mit deinen Medikamenten)', inter.length ? h('ul', {}, inter.map((i) => h('li', {}, i.msg, qb(i), h('div', { class: 'small muted' }, i.between.join(' + '))))) : null),
    sec('🗒 Eigene Merkhinweise', a.notes.length ? h('dl', {}, a.notes.map((n) => [h('dt', {}, n.t), h('dd', {}, n.e)])) : null),
    sec('🧩 Weitere Fachwörter – Wortbestandteile', a.decoded.length ? h('dl', {}, [...a.decoded.map((w) => [h('dt', {}, w.word), h('dd', {}, w.parts.join(' + '))]), h('dd', { class: 'tiny muted' }, 'Bausteine ohne Zusatz sind durch zwei Quellen geprüft (MSD Manual, EAH Jena, Uni Lübeck, Patientenombudsschaft Steiermark). „(1 Quelle)“ = nur eine Quelle, „(ungeprüft)“ = keine Quelle gefunden. Die Zerlegung ist nur eine Lesehilfe.')]) : null, false),
    sec('🧪 Alle erkannten Laborwerte', a.labs.length ? h('table', { class: 'tbl' }, h('tr', {}, h('th', {}, 'Wert'), h('th', {}, 'Ergebnis'), h('th', {}, 'Norm'), h('th', {}, '')),
      a.labs.map((l) => h('tr', { class: l.status }, h('td', {}, l.name), h('td', {}, `${l.raw} ${l.unit}`), h('td', {}, `${l.lo}–${l.hi === Infinity ? '' : l.hi}`), h('td', {}, l.status)))) : null, false),
    h('div', { class: 'row wrap' },
      h('button', { onclick: async () => shareOrDownload(await reportPDF(d, a), `Erklaerung_${(d.title || 'Dokument').replace(/[^\wäöüÄÖÜß-]+/g, '_')}.pdf`) }, '📄 Erklärung als PDF'),
      h('button', { onclick: () => { lz.docIds = [d.id]; go('laufzettel'); } }, '📝 In Laufzettel übernehmen'),
      h('button', { onclick: () => { wissenPrefill = { kind: 'term', t: '' }; go('wissen'); } }, '➕ Begriff ergänzen')));
}
// Prüfen: Foto und erkannter Text nebeneinander, Zahlen/Werte hervorgehoben
// Markierten Text weiterverwenden: als Kontakt, in den Notizblock, für eine KI-Frage
function contactFromText(t) {
  const lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const c = { name: '', person: '', phone: '', fax: '', email: '', address: '', note: '' };
  const rest = [];
  for (const l of lines) {
    const mail = l.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
    if (mail && !c.email) { c.email = mail[0]; continue; }
    const fax = l.match(/fax\.?:?\s*([+\d][\d\s/()-]{5,}\d)/i);
    if (fax && !c.fax) { c.fax = fax[1].trim(); continue; }
    const tel = l.match(/(?:\+49|0049|\b0)[1-9][\d\s/()-]{5,}\d/);
    if (tel && !c.phone) { c.phone = tel[0].trim(); continue; }
    if (/\b\d{5}\s+\S/.test(l) || /(straße|strasse|str\.|weg|gasse|platz|allee|ring)\s*\d/i.test(l)) { c.address = [c.address, l].filter(Boolean).join(', '); continue; }
    rest.push(l);
  }
  c.name = rest.shift() || '';
  c.person = rest.shift() || '';
  c.note = rest.join(' ');
  return c;
}
async function memoAdd(text, src) {
  await save({ id: S.uid(), type: 'memo', text: text.trim(), src: src || '', date: today(), createdAt: Date.now() });
}
async function kiFrage(text, d) {
  const map = d?.anonMap || (getItem('recherche-map') || {}).map || {};
  const r = anonymize(text, { profile: profile(), enabled: Object.fromEntries(DETECTORS.map((x) => [x.id, x.on])), map });
  if (d) { d.anonMap = map; await save(d); } else await save({ id: 'recherche-map', type: 'anonmap', map });
  const ta = h('textarea', { rows: 8, value: r.text });
  const ok = await modal('Für KI-Frage – das wird geteilt', h('div', {},
    h('p', { class: 'small warn' }, `${countPlaceholders(r.text)} Stellen wurden ersetzt. Bitte selbst durchlesen und bei Bedarf weiter kürzen – nur dieser Text verlässt die App.`), ta,
    h('p', { class: 'small muted' }, d ? 'Die Antwort kannst du im Dokument unter „Anonymisieren → Antwort zurückholen“ einfügen.' : 'Die Antwort kannst du unter Mehr → Internet-Recherche zurückholen.')),
  [{ label: '📋 Kopieren', fn: async () => { await copyText(ta.value); toast('Kopiert. Die Zwischenablage wird nach 60 Sekunden geleert.'); return true; } }]);
  return ok;
}
document.addEventListener('selectionchange', () => document.activeElement?._selUpd?.());
function selectionMenu(ta, d) {
  const bar = h('div', { class: 'selmenu', role: 'toolbar', 'aria-label': 'Markierten Text verwenden' });
  const sel = () => ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
  let last = null;
  const upd = () => {
    const t = sel();
    if (t === last) return;
    last = t;
    bar.innerHTML = '';
    if (t.length < 2) return;
    bar.append(
      h('button', { class: 'small', onmousedown: (e) => e.preventDefault(), onclick: () => editContact({ ...contactFromText(t), note: d ? `aus: ${d.title}` : '' }) }, '👤 Als Kontakt'),
      h('button', { class: 'small', onmousedown: (e) => e.preventDefault(), onclick: async () => { await memoAdd(t, d ? d.title : ''); toast('In den Notizblock gelegt.'); } }, '📝 In Notizblock'),
      h('button', { class: 'small', onmousedown: (e) => e.preventDefault(), onclick: () => kiFrage(t, d) }, '🌐 Für KI-Frage'));
  };
  for (const ev of ['select', 'mouseup', 'keyup', 'touchend']) ta.addEventListener(ev, () => setTimeout(upd, 0));
  ta._selUpd = upd;
  return bar;
}
function tabReview(d) {
  if (ocrJobs.has(d.id)) return h('div', { class: 'empty' }, 'Der Text wird gerade erkannt …');
  const imgs = h('div', { class: 'review-imgs' });
  (async () => { for (const b of (d.blobs || []).filter((x) => x.mime.startsWith('image/'))) { const x = await loadBlob(b); if (!x) continue; const u = URL.createObjectURL(new Blob([x.bytes], { type: x.mime })); imgs.append(h('img', { src: u, onload: () => setTimeout(() => URL.revokeObjectURL(u), 60000) })); } })();
  const ta = h('textarea', { class: 'big', value: d.text || '' });
  let timer;
  ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => { d.text = ta.value; delete d._ab; await save(d); render(); }, 1200); });
  const a = analyze(d.text || '', kb);
  const labs = a.labs.length ? h('table', { class: 'tbl' }, h('tr', {}, h('th', {}, 'Wert'), h('th', {}, 'Erkannt'), h('th', {}, 'Zeile im Text')),
    a.labs.map((l) => h('tr', { class: l.status === 'unklar' ? 'unklar' : '' }, h('td', {}, l.name), h('td', {}, `${l.raw} ${l.unit}`, l.status === 'unklar' ? h('div', { class: 'small' }, '⚠️ Einheit ungewöhnlich – bitte prüfen') : null), h('td', { class: 'small' }, l.line)))) : null;
  const keep = !!settings().keepScans;
  return h('div', {},
    h('p', { class: 'small muted' }, 'Vergleiche den Text mit dem Foto, besonders Zahlen, Einheiten und Datum. Fehler direkt im Text korrigieren.'),
    h('div', { class: 'review' }, imgs, h('div', {}, ta, selectionMenu(ta, d))),
    labs ? h('details', { class: 'card', open: true }, h('summary', {}, `🧪 Erkannte Werte (${a.labs.length}) – bitte mit dem Papier vergleichen`), labs) : null,
    h('div', { class: 'row wrap' }, h('button', { class: 'primary', onclick: async () => {
      d.text = ta.value;
      const scans = (d.blobs || []).filter((b) => /^scan-/.test(b.name || ''));
      if (!keep && scans.length) {
        if (!(await confirmBox('Geprüft – Fotos löschen?', `Der Text bleibt gespeichert. Die ${scans.length} Foto(s) werden endgültig gelöscht. Das Papier-Original bewahrst du selbst auf${d.storage ? ' (' + d.storage + ')' : ''}.`, 'Geprüft, Fotos löschen', 'primary'))) return;
        for (const b of scans) await S.deleteBlob(b.id);
        d.blobs = d.blobs.filter((b) => !scans.includes(b));
        d.scansRemoved = (d.scansRemoved || 0) + scans.length;
      }
      d.needsReview = false; d.reviewed = today(); delete d._ab; await save(d);
      docTab = 'erklaerung'; toast('Gespeichert.'); render();
    } }, keep ? '✓ Geprüft' : '✓ Geprüft – Fotos löschen')));
}
function tabText(d) {
  const ta = h('textarea', { class: 'big', value: d.text || '', placeholder: 'Text des Dokuments oder eigene Notiz …' });
  let timer;
  ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => { d.text = ta.value; delete d._ab; await save(d); }, 700); });
  return h('div', {}, h('p', { class: 'muted small' }, 'Die Texterkennung macht manchmal Fehler – hier kannst du den Text korrigieren. Änderungen werden automatisch gespeichert. Tipp: Text markieren, dann „Als Kontakt“, „In Notizblock“ oder „Für KI-Frage“.'), ta, selectionMenu(ta, d),
    (d.blobs || []).length ? h('button', { onclick: async () => {
      if (!(await confirmBox('Text neu erkennen?', 'Der aktuelle Text wird durch eine neue Texterkennung ersetzt.', 'Neu erkennen', 'primary'))) return;
      d.text = ''; await save(d);
      const srcs = [];
      for (const b of d.blobs) { const x = await loadBlob(b); if (!x) continue; srcs.push({ kind: x.mime.includes('pdf') ? 'pdf' : 'img', bytes: x.bytes, mime: x.mime }); }
      runOcrForDoc(d, srcs); render();
    } }, '🔁 Text neu erkennen') : null);
}
function tabPages(d) {
  const wrap = h('div', { class: 'pages' });
  if (!(d.blobs || []).length) wrap.append(h('div', { class: 'empty' }, d.scansRemoved ? `Die Fotos wurden nach der Prüfung gelöscht.${d.storage ? ' Papier-Original: ' + d.storage + '.' : ' Tipp: oben den Ablageort des Papier-Originals eintragen.'}` : 'Keine Seiten/Bilder gespeichert.'));
  (async () => {
    for (const b of d.blobs || []) {
      const x = await loadBlob(b);
      if (!x) { if (b.onStick) wrap.append(h('div', { class: 'card warnbox' }, `🔌 „${b.name || 'Seite'}“ liegt auf dem USB-Stick. Bitte den Stick einstecken und die Seite neu öffnen.`)); continue; }
      const box = h('div', { class: 'pagebox' });
      if (b.onStick) box.append(h('div', { class: 'small muted' }, '🔌 vom USB-Stick geladen'));
      if (x.mime.includes('pdf')) { await renderPdfPages(x.bytes, box); }
      else {
        const url = URL.createObjectURL(new Blob([x.bytes], { type: x.mime }));
        box.append(h('img', { src: url, class: 'page', onload: () => setTimeout(() => URL.revokeObjectURL(url), 1000) }));
      }
      box.append(h('div', { class: 'row' },
        h('button', { class: 'small', onclick: () => shareOrDownload(new Blob([x.bytes], { type: x.mime }), b.name || ('seite.' + (x.mime.includes('pdf') ? 'pdf' : 'jpg'))) }, 'Exportieren (unverschlüsselt)'),
        h('button', { class: 'small danger', onclick: async () => { if (await confirmBox('Seite löschen?', 'Diese Seite wird endgültig gelöscht.', 'Löschen')) { await S.deleteBlob(b.id); if (b.onStick) await Stick.remove(b.onStick).catch(() => {}); d.blobs = d.blobs.filter((z) => z.id !== b.id); await save(d); render(); } } }, 'Löschen')));
      wrap.append(box);
    }
  })();
  return wrap;
}

let anonState = {};
function tabAnon(d) {
  const st = anonState[d.id] || (anonState[d.id] = { enabled: Object.fromEntries(DETECTORS.map((x) => [x.id, x.on])), extra: '', out: '', withPrompt: true });
  const out = h('textarea', { class: 'big', value: st.out, placeholder: 'Hier erscheint der anonymisierte Text …', oninput: (e) => { st.out = e.target.value; } });
  const info = h('p', { class: 'small muted' }, st.out ? `${countPlaceholders(st.out)} Stellen ersetzt.` : '');
  const run = async () => {
    const r = anonymize(d.text || '', { profile: profile(), enabled: st.enabled, extra: st.extra.split(/[,;\n]/), map: d.anonMap || (d.anonMap = {}) });
    st.out = r.text; out.value = r.text; info.textContent = `${countPlaceholders(r.text)} Stellen ersetzt. Bitte trotzdem selbst durchlesen!`;
    await save(d);
  };
  const prompt = 'Ich habe einen medizinischen Text anonymisiert (Platzhalter wie [PERSON_1] bitte unverändert lassen). Bitte erkläre ihn mir in einfacher Sprache: Was bedeuten die Fachbegriffe, welche Werte sind auffällig, was sollte ich beachten und welche Fragen kann ich meiner Ärztin/meinem Arzt stellen?\n\n---\n';
  const back = h('textarea', { placeholder: 'Antwort aus dem Internet / KI hier einfügen …' });
  const preview = h('div', { class: 'preview' });
  return h('div', {},
    h('div', { class: 'note' }, 'So bleibt Persönliches in der App: Persönliche Angaben werden durch Platzhalter ersetzt. Die Zuordnung bleibt verschlüsselt hier. Die Antwort aus dem Internet kannst du unten wieder einfügen – die Platzhalter werden dann zurückübersetzt.'),
    h('div', { class: 'card' }, h('strong', {}, 'Was soll entfernt werden?'),
      DETECTORS.map((x) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.enabled[x.id], onchange: (e) => { st.enabled[x.id] = e.target.checked; } }), x.label)),
      h('label', { class: 'field' }, h('span', {}, 'Zusätzlich entfernen (durch Komma getrennt)'), h('input', { value: st.extra, placeholder: 'z. B. Arbeitgeber, Ortsteil, seltene Erkrankung …', oninput: (e) => { st.extra = e.target.value; } })),
      profile().lastName ? null : h('p', { class: 'small warn' }, 'Tipp: Trage unter Mehr → Profil deinen Namen, Geburtsdatum und Adresse ein. Dann werden diese überall zuverlässig erkannt.'),
      h('p', { class: 'small muted' }, `🕶 Eigene Schwärz-Liste: ${String(profile().extraTerms || '').split(/[,;\n]/).filter((x) => x.trim()).length} Einträge – gilt immer (Mehr → Profil → „Immer schwärzen“).`),
      h('button', { class: 'primary', onclick: run }, '🕶 Anonymisieren')),
    out, info,
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.withPrompt, onchange: (e) => { st.withPrompt = e.target.checked; } }), 'Beim Kopieren eine Frage-Vorlage voranstellen'),
    h('div', { class: 'row wrap' },
      h('button', { onclick: async () => { await copyText((st.withPrompt ? prompt : '') + out.value); toast('Kopiert. Die Zwischenablage wird nach 60 Sekunden automatisch geleert.'); } }, '📋 Kopieren'),
      h('button', { onclick: () => shareOrDownload(new Blob([(st.withPrompt ? prompt : '') + out.value], { type: 'text/plain' }), 'anonymisiert.txt') }, '💾 Als Textdatei')),
    h('div', { class: 'card' }, h('strong', {}, '↩️ Antwort zurückholen'),
      h('p', { class: 'small muted' }, 'Füge die Antwort ein. Platzhalter wie [PERSON_1] werden wieder durch deine echten Angaben ersetzt und als Notiz zu diesem Dokument gespeichert.'),
      back,
      h('div', { class: 'row wrap' },
        h('button', { onclick: () => { preview.textContent = deanonymize(back.value, d.anonMap || {}); } }, 'Vorschau'),
        h('button', { class: 'primary', onclick: async () => {
          if (!back.value.trim()) return;
          (d.notes = d.notes || []).push({ id: S.uid(), date: today(), src: 'Recherche (anonymisiert)', text: deanonymize(back.value, d.anonMap || {}) });
          await save(d); back.value = ''; preview.textContent = ''; toast('Als Notiz gespeichert.'); docTab = 'notizen'; render();
        } }, 'Zurückübersetzen & speichern')),
      preview));
}
function tabNotes(d) {
  const ta = h('textarea', { placeholder: 'Neue Notiz, z. B. was der Arzt gesagt hat …' });
  return h('div', {},
    (d.notes || []).slice().reverse().map((n) => h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('span', { class: 'small muted' }, `${de(n.date)} · ${n.src || 'Notiz'}`),
        h('button', { class: 'small ghost', onclick: async () => { d.notes = d.notes.filter((x) => x.id !== n.id); await save(d); render(); } }, '✕')),
      h('div', { class: 'pre' }, n.text))),
    ta, h('button', { class: 'primary', onclick: async () => { if (!ta.value.trim()) return; (d.notes = d.notes || []).push({ id: S.uid(), date: today(), src: 'Notiz', text: ta.value }); await save(d); render(); } }, 'Notiz speichern'));
}

// ---------------- Scanner (Kamera in der App, keine Galerie) ----------------
let stream = null;
let scanPages = [];
let scanTarget = null;
let scanMode = null;
function stopCamera() { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } }
function addPages(d) { scanTarget = d.id; go('scan'); }
function scannerView() {
  const video = h('video', { autoplay: true, playsinline: true, muted: true });
  const freeze = h('img', { class: 'freeze', alt: '' });
  const heart = h('div', { class: 'heart', 'aria-hidden': 'true' }, '❤️');
  const stage = h('div', { class: 'scan-stage' }, video, freeze, heart);
  const thumbs = h('div', { class: 'thumbs' });
  const status = h('div', { class: 'scan-status' }, 'Kamera wird gestartet …');
  const tools = h('div', { class: 'scan-tools' });
  const drawThumbs = () => {
    thumbs.innerHTML = '';
    scanPages.forEach((p, i) => thumbs.append(h('div', { class: 'thumb' }, h('img', { src: p.url }), h('span', { class: 'thumb-state' }, p.done ? '✓' : '…'), h('button', { onclick: () => { URL.revokeObjectURL(p.url); scanPages.splice(i, 1); drawThumbs(); } }, '✕'))));
    const offen = scanPages.filter((p) => !p.done).length;
    status.textContent = scanPages.length ? `${scanPages.length} Seite(n) aufgenommen${offen ? ` · Text wird schon gelesen (${scanPages.length - offen} fertig)` : ' · Text gelesen'} – weitere aufnehmen oder „Fertig“` : (scanMode === 'memo' ? 'Zettel flach hinlegen, gut ausleuchten. Handschrift wird oft nur teilweise erkannt.' : scanMode === 'medplan' ? 'Ganze Seite fotografieren, mit dem Code unten rechts. Der Code enthält Dosierung und Einnahmezeiten, die Medikamentennamen stehen aber meist nur im Text. Bei mehreren Seiten jede Seite einzeln aufnehmen.' : 'Dokument flach hinlegen, gut ausleuchten, dann auslösen.');
  };
  // Zoom und Taschenlampe nur anzeigen, wenn die Kamera sie anbietet
  const setupTools = (track) => {
    tools.innerHTML = '';
    const caps = track.getCapabilities?.() || {};
    if (caps.torch) {
      let on = false;
      const b = h('button', { class: 'ghost light', 'aria-pressed': 'false', onclick: async () => { on = !on; try { await track.applyConstraints({ advanced: [{ torch: on }] }); b.textContent = on ? '🔦 Licht aus' : '🔦 Licht an'; b.setAttribute('aria-pressed', String(on)); } catch (e) { on = !on; toast('Licht lässt sich hier nicht schalten.'); } } }, '🔦 Licht an');
      tools.append(b);
    }
    if (caps.zoom && caps.zoom.max > caps.zoom.min) {
      const cur = track.getSettings?.().zoom || caps.zoom.min;
      const lab = h('span', { class: 'small' }, `${(+cur).toFixed(1)}×`);
      tools.append(h('label', { class: 'zoom' }, '🔍', h('input', { type: 'range', min: caps.zoom.min, max: Math.min(caps.zoom.max, 8), step: caps.zoom.step || 0.1, value: cur, 'aria-label': 'Zoom',
        oninput: (e) => { const z = +e.target.value; lab.textContent = `${z.toFixed(1)}×`; track.applyConstraints({ advanced: [{ zoom: z }] }).catch(() => {}); } }), lab));
    }
  };
  const start = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
      video.srcObject = stream; drawThumbs();
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities?.() || {};
      if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      // Manche Geräte melden Zoom/Licht erst, wenn das Bild läuft
      setupTools(track); video.addEventListener('playing', () => setupTools(track), { once: true });
    } catch (e) {
      status.textContent = 'Kamera nicht verfügbar (' + e.name + '). Bitte Kamerazugriff erlauben – oder Bilddatei wählen.';
    }
  };
  // Text schon während des Fotografierens lesen
  const addPage = (blob) => {
    const p = { blob, url: URL.createObjectURL(blob), done: false };
    p.pre = recognizePage(blob).then((r) => { p.done = true; if (view === 'scan') drawThumbs(); return r; }, (e) => { p.done = true; throw e; });
    p.pre.catch(() => {});
    scanPages.push(p);
  };
  let shooting = Promise.resolve();
  const shoot = () => (shooting = shooting.then(shootNow, shootNow));
  const shootNow = async () => {
    if (!stream || !video.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    c.width = c.height = 0;
    addPage(blob);
    // Deutliche Bestätigung: Bild bleibt kurz stehen, ein Herz erscheint, Handy vibriert
    freeze.src = scanPages[scanPages.length - 1].url;
    stage.classList.remove('shot'); void stage.offsetWidth; stage.classList.add('shot');
    setTimeout(() => stage.classList.remove('shot'), 900);
    navigator.vibrate?.(60);
    drawThumbs();
  };
  const finish = async () => {
    await shooting; // ein gerade ausgelöstes Foto erst fertig übernehmen (sonst geht es bei schnellem „Fertig“ verloren)
    stopCamera();
    if (!scanPages.length) { scanTarget = null; go('docs'); return; }
    if (scanMode === 'memo') {
      // Zettel für den Notizblock: nur der Text bleibt, die Fotos werden nicht gespeichert
      const pres = scanPages.map((p) => p.pre); scanPages.forEach((p) => URL.revokeObjectURL(p.url)); scanPages = []; scanMode = null;
      status.textContent = 'Text wird gelesen …';
      const texts = (await Promise.all(pres.map((p) => p.catch(() => ({ text: '' }))))).map((r) => r.text.trim()).filter(Boolean);
      await memoAdd(texts.join('\n\n') || '(kein Text erkannt – bitte abtippen)', 'Zettel fotografiert – Text bitte prüfen');
      memoOpen = byType('memo').sort((a, b) => b.createdAt - a.createdAt)[0]?.id || null;
      go('notizblock'); return;
    }
    status.textContent = 'Verschlüssele …';
    const blobs = []; const srcs = [];
    for (const p of scanPages) {
      const bytes = new Uint8Array(await p.blob.arrayBuffer());
      const id = await S.putBlob(bytes, 'image/jpeg');
      blobs.push({ id, mime: 'image/jpeg', name: `scan-${blobs.length + 1}.jpg` });
      srcs.push({ kind: 'img', bytes, mime: 'image/jpeg', scanId: id, pre: p.pre });
      URL.revokeObjectURL(p.url);
    }
    scanPages = [];
    let d;
    if (scanTarget && getItem(scanTarget)) { d = getItem(scanTarget); d.blobs = [...(d.blobs || []), ...blobs]; await save(d); }
    else d = await newDoc({ title: 'Scan vom ' + new Date().toLocaleDateString('de-DE'), blobs });
    scanTarget = null;
    const mode = scanMode; scanMode = null;
    if (mode === 'medplan') { d.category = 'Medikation'; d.title = 'Medikationsplan ' + new Date().toLocaleDateString('de-DE'); await save(d); }
    runOcrForDoc(d, srcs).then(() => { if (mode === 'medplan' && view === 'doc' && viewArg === d.id) importMedsFromDoc(getItem(d.id)); });
    docTab = mode === 'medplan' ? 'erklaerung' : 'pruefen'; go('doc', d.id);
  };
  const fromFile = async () => {
    const files = await pickFile('image/*', true);
    for (const f of files) addPage(f);
    drawThumbs();
  };
  setTimeout(start, 0);
  return h('div', { class: 'scanner' },
    h('div', { class: 'scan-top' }, h('button', { class: 'ghost light', onclick: () => { stopCamera(); scanPages.forEach((p) => URL.revokeObjectURL(p.url)); scanPages = []; scanTarget = null; const m = scanMode; scanMode = null; go(m === 'memo' ? 'notizblock' : m === 'medplan' ? 'meds' : 'docs'); } }, '✕ Abbrechen'),
      h('span', {}, '🔒 Fotos bleiben nur in der App'), h('button', { class: 'ghost light', onclick: fromFile }, '🖼 Datei')),
    stage, tools, status, thumbs,
    h('div', { class: 'scan-bar' }, h('span', {}), h('button', { class: 'shutter', onclick: shoot, 'aria-label': 'Aufnehmen' }), h('button', { class: 'primary', onclick: finish }, 'Fertig')));
}

// ---------------- Notizblock ----------------
let memoOpen = null;
// Diktat nur über die Android-App und nur mit Spracherkennung AUF dem Gerät (nie über das Internet)
const canDictate = () => !!(window.MGAndroid && window.MGAndroid.dictateAvailable && window.MGAndroid.dictateAvailable());
function dictate(onText) {
  return new Promise((ok) => {
    window.MGDictation = (text, err) => { window.MGDictation = null; if (err) toast(err, 6000); else if (text) onText(text); ok(); };
    window.MGAndroid.dictate();
  });
}
function notizblockView() {
  const memos = byType('memo').sort((a, b) => b.createdAt - a.createdAt);
  const editor = (m) => {
    const ta = h('textarea', { class: 'big', value: m.text, placeholder: 'Notiz …' });
    let timer;
    ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => { m.text = ta.value; await save(m); }, 600); });
    setTimeout(() => ta.focus(), 50);
    return h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('strong', {}, de(m.date)), h('button', { class: 'small ghost', onclick: () => { memoOpen = null; render(); } }, 'Schließen')),
      m.src ? h('div', { class: 'small muted' }, m.src) : null,
      ta, selectionMenu(ta, null),
      h('div', { class: 'row wrap' },
        canDictate() ? h('button', { class: 'small', onclick: () => dictate(async (t) => { ta.value = (ta.value ? ta.value.trimEnd() + ' ' : '') + t; m.text = ta.value; await save(m); }) }, '🎤 Weiter diktieren') : null,
        h('button', { class: 'small', onclick: async () => { m.text = ta.value; const d = await newDoc({ title: 'Notiz ' + de(m.date), category: 'Notiz', text: m.text }); await remove(m); memoOpen = null; go('doc', d.id); } }, '📄 Als Dokument ablegen'),
        h('button', { class: 'small', onclick: async () => { await copyText(ta.value); toast('Kopiert.'); } }, '📋 Kopieren'),
        h('button', { class: 'small danger', onclick: async () => { if (await confirmBox('Notiz löschen?', 'Die Notiz wird endgültig gelöscht.', 'Löschen')) { await remove(m); memoOpen = null; render(); } } }, '🗑 Löschen')));
  };
  const newMemo = async (text = '', src = '') => { await memoAdd(text, src); memoOpen = byType('memo').sort((a, b) => b.createdAt - a.createdAt)[0].id; render(); };
  const open = memos.find((m) => m.id === memoOpen);
  return h('section', {}, back(), h('h2', {}, '📝 Notizblock'),
    h('p', { class: 'small muted' }, 'Schnelle Notizen, verschlüsselt wie alles andere. Fertige Notizen kannst du als Dokument ablegen.'),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => newMemo() }, '✍️ Neue Notiz'),
      h('button', { onclick: () => { scanMode = 'memo'; go('scan'); } }, '📷 Zettel fotografieren'),
      canDictate() ? h('button', { onclick: () => dictate((t) => newMemo(t, 'diktiert')) }, '🎤 Diktieren') : null),
    h('p', { class: 'small muted' }, '📷 Zettel: Gedruckte Schrift wird gut erkannt, Handschrift oft nur teilweise – den Text bitte immer prüfen. Das Foto wird nicht gespeichert.',
      canDictate() ? ' 🎤 Diktat läuft nur mit der Spracherkennung auf dem Gerät, nichts geht ins Internet.' : ' 🎤 Diktieren gibt es in der Android-App (mit deutschem Offline-Sprachpaket).'),
    open ? editor(open) : null,
    memos.filter((m) => m !== open).map((m) => h('button', { class: 'card doc', onclick: () => { memoOpen = m.id; render(); } },
      h('div', { class: 'row between' }, h('strong', {}, snippet(m.text, 60) || '(leer)'), h('span', { class: 'small muted' }, de(m.date))),
      m.text.length > 60 ? h('div', { class: 'small snip' }, snippet(m.text.slice(60), 160)) : null)),
    memos.length ? null : h('div', { class: 'empty' }, 'Noch keine Notizen.'));
}

// ---------------- Laufzettel ----------------
const lz = { doctor: '', date: '', reason: '', complaints: '', questions: '', docIds: [], includePerson: true, includeDiary: true, includeMeds: true };
function suggestLaufzettel() {
  const p = profile();
  const recent = byType('doc').sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
  if (!lz.docIds.length) lz.docIds = recent.filter((d) => analyze(d.text || '', kb).abnormal.length).slice(0, 3).map((d) => d.id);
  const qs = new Set(lz.questions.split('\n').filter(Boolean));
  for (const id of lz.docIds) {
    const d = getItem(id); if (!d) continue;
    const a = analyze(d.text || '', kb);
    a.abnormal.forEach((l) => qs.add(`Mein ${l.name}-Wert ist ${l.status} (${l.raw} ${l.unit}) – was bedeutet das für mich, muss ich etwas tun?`));
    if (a.icd.length || a.terms.some((t) => /V\.\s?a\./.test(d.text))) qs.add(`Was genau bedeutet der Befund „${d.title}“ für mich?`);
  }
  const meds = activeMeds();
  const inter = interactionsFor(meds.map((m) => findMeds(m.name, kb.meds)[0]).filter(Boolean));
  if (inter.length) qs.add('Passen meine Medikamente zusammen? (Die App hat mögliche Wechselwirkungen gefunden.)');
  if (meds.length) qs.add('Muss ich an meinen Medikamenten etwas ändern? Wie lange soll ich sie nehmen?');
  qs.add('Wann soll ich wiederkommen und woran merke ich, dass ich früher kommen sollte?');
  lz.questions = [...qs].join('\n');
  if (!lz.doctor && p.gp) lz.doctor = p.gp;
}
function laufzettelData() {
  const p = profile();
  const meds = lz.includeMeds ? activeMeds() : [];
  const kbMeds = meds.map((m) => findMeds(m.name, kb.meds)[0]).filter(Boolean);
  const diary = lz.includeDiary ? byType('diary').filter((x) => x.date >= new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)).sort((a, b) => a.date.localeCompare(b.date)) : [];
  return {
    doctor: lz.doctor, date: lz.date, reason: lz.reason, complaints: lz.complaints,
    person: lz.includePerson ? { name: [p.firstName, p.lastName].filter(Boolean).join(' '), birthDate: p.birthDate, insurer: p.insurer, insuranceNo: p.insuranceNo, gp: p.gp, emergency: p.emergency } : null,
    diagnoses: p.diagnoses || '', allergies: p.allergies || '',
    meds: meds.map((m) => ({ name: m.name, dose: m.dose, schedule: m.schedule, reason: m.reason })),
    interactions: interactionsFor(kbMeds).map((i) => i.msg + (i.q ? '' : ' (nicht durch Quelle bestätigt)')),
    symptoms: diary.map((x) => ({ date: x.date, text: x.text, severity: x.severity })),
    findings: lz.docIds.map(getItem).filter(Boolean).map((d) => { const a = analyze(d.text || '', kb); return { title: d.title, date: d.date, doctor: d.doctor, abnormal: a.abnormal }; }),
    questions: lz.questions.split('\n').map((x) => x.trim()).filter(Boolean),
  };
}
function laufzettelView() {
  const f = (k, label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const bind = (k, tag = 'input', attrs = {}) => h(tag, { ...attrs, value: lz[k], oninput: (e) => { lz[k] = e.target.value; } });
  const chk = (k, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: lz[k], onchange: (e) => { lz[k] = e.target.checked; } }), label);
  const docs = byType('doc').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return h('section', {},
    h('h2', {}, 'Laufzettel für den Arzt'),
    h('p', { class: 'muted' }, 'Fasst alles Wichtige auf ein bis zwei Seiten zusammen – zum Ausdrucken oder Zeigen. „Vorschlag erstellen“ füllt Fragen und Befunde automatisch aus deinen Daten.'),
    h('button', { class: 'primary', onclick: () => { suggestLaufzettel(); render(); } }, '✨ Vorschlag erstellen'),
    h('div', { class: 'card' },
      h('div', { class: 'grid2' }, f('doctor', 'Termin bei', bind('doctor', 'input', { placeholder: 'z. B. Hausarzt Dr. …' })), f('date', 'Datum', bind('date', 'input', { type: 'date' }))),
      f('reason', 'Anlass / Worum geht es?', bind('reason', 'textarea', { rows: 2 })),
      f('complaints', 'Aktuelle Beschwerden (seit wann, wie stark, was hilft?)', bind('complaints', 'textarea', { rows: 3 })),
      f('questions', 'Meine Fragen (eine pro Zeile)', bind('questions', 'textarea', { rows: 6 }))),
    h('div', { class: 'card' }, h('strong', {}, 'Befunde anhängen (auffällige Werte werden übernommen)'),
      docs.length ? docs.slice(0, 30).map((d) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: lz.docIds.includes(d.id), onchange: (e) => { lz.docIds = e.target.checked ? [...lz.docIds, d.id] : lz.docIds.filter((x) => x !== d.id); } }), `${d.title} (${de(d.date)})`)) : h('p', { class: 'muted small' }, 'Noch keine Dokumente.')),
    h('div', { class: 'card' },
      chk('includePerson', 'Persönliche Daten aus dem Profil aufnehmen'),
      chk('includeMeds', `Medikamentenliste aufnehmen (${activeMeds().length})`),
      chk('includeDiary', 'Beschwerde-Tagebuch der letzten 30 Tage aufnehmen'),
      h('p', { class: 'small muted' }, 'Diagnosen und Allergien kommen aus Mehr → Profil.')),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: async () => shareOrDownload(await laufzettelPDF(laufzettelData()), `Laufzettel_${lz.date || today()}.pdf`) }, '📄 PDF erstellen'),
      lz.date ? h('button', { onclick: async () => { await save({ id: S.uid(), type: 'reminder', title: `Arzttermin${lz.doctor ? ': ' + lz.doctor : ''}`, date: lz.date, time: '', repeat: 'none', note: 'Laufzettel mitnehmen!', createdAt: Date.now() }); toast('Termin unter „Termine“ angelegt.'); } }, '📅 Termin als Erinnerung') : null));
}

// ---------------- Termine & Erinnerungen ----------------
function termineView() {
  const st = settings();
  const rs = byType('reminder').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const rep = { none: 'einmalig', daily: 'täglich', weekly: 'wöchentlich', monthly: 'monatlich', yearly: 'jährlich' };
  const exportICS = (list) => shareOrDownload(new Blob([buildICS(list, { neutral: st.neutralIcs })], { type: 'text/calendar' }), list.length === 1 ? 'erinnerung.ics' : 'erinnerungen.ics');
  return h('section', {},
    h('h2', {}, 'Termine & Erinnerungen'),
    h('p', { class: 'muted' }, 'Erinnerungen werden als Kalenderdatei (.ics) exportiert. Öffne die Datei, dann übernimmt dein Kalender (Google, Apple, Outlook …) den Termin.'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.neutralIcs, onchange: async (e) => { st.neutralIcs = e.target.checked; await save(st); } }),
      'Neutrale Titel im Kalender (z. B. „Erinnerung“ statt „Kontrolle Schilddrüse“) – empfohlen, da Kalender oft in der Cloud liegen'),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => editReminder() }, '+ Neue Erinnerung'),
      h('button', { onclick: vorsorgeDialog }, '🩺 Vorsorge-Erinnerungen'),
      rs.length ? h('button', { onclick: () => exportICS(rs) }, '📅 Alle als Kalenderdatei') : null),
    rs.length ? rs.map((r) => h('div', { class: 'card' + (r.date < today() && r.repeat === 'none' ? ' past' : '') },
      h('div', { class: 'row between' }, h('strong', {}, r.title), h('span', { class: 'chip' }, r.interval > 1 && r.repeat === 'yearly' ? `alle ${r.interval} Jahre` : (rep[r.repeat] || ''))),
      h('div', { class: 'small muted' }, `${de(r.date)}${r.time ? ' um ' + r.time : ''}${st.neutralIcs ? ' · Kalendertitel: „' + (r.neutralTitle || 'Erinnerung') + '“' : ''}`),
      r.note ? h('div', { class: 'small' }, r.note) : null,
      h('div', { class: 'row wrap' }, h('button', { class: 'small', onclick: () => exportICS([r]) }, '📅 In Kalender'),
        h('button', { class: 'small', onclick: () => editReminder(r) }, 'Bearbeiten'),
        h('button', { class: 'small danger', onclick: async () => { await remove(r); render(); } }, 'Löschen')))) : h('div', { class: 'empty' }, 'Noch keine Erinnerungen. Vorschläge findest du auch in der Erklärung eines Dokuments.'));
}
async function editReminder(r = null) {
  const x = r ? { ...r } : { id: S.uid(), type: 'reminder', title: '', date: today(), time: '09:00', repeat: 'none', note: '', neutralTitle: 'Erinnerung', alarm: 30, createdAt: Date.now() };
  const i = (k, attrs = {}) => h('input', { ...attrs, value: x[k] ?? '', oninput: (e) => { x[k] = e.target.value; } });
  const ok = await modal(r ? 'Erinnerung bearbeiten' : 'Neue Erinnerung', h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Titel'), i('title', { placeholder: 'z. B. Blutabnahme nüchtern' })),
    h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Datum'), i('date', { type: 'date' })), h('label', { class: 'field' }, h('span', {}, 'Uhrzeit (leer = ganztägig)'), i('time', { type: 'time' }))),
    h('label', { class: 'field' }, h('span', {}, 'Wiederholen'), h('select', { onchange: (e) => { x.repeat = e.target.value; } }, [['none', 'nicht'], ['daily', 'täglich'], ['weekly', 'wöchentlich'], ['monthly', 'monatlich'], ['yearly', 'jährlich']].map(([v, l]) => h('option', { value: v, selected: x.repeat === v }, l)))),
    h('label', { class: 'field' }, h('span', {}, 'Neutraler Kalendertitel'), i('neutralTitle')),
    h('label', { class: 'field' }, h('span', {}, 'Notiz'), h('textarea', { value: x.note, oninput: (e) => { x.note = e.target.value; } }))),
  [{ label: 'Speichern', fn: () => (x.title && x.date ? true : (toast('Titel und Datum angeben.'), false)) }]);
  if (ok) { await save(x); render(); }
}

// ---------------- Impfungen & Vorsorge ----------------
const addYears = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(Date.UTC(y + n, m - 1, d)); return x.toISOString().slice(0, 10); };
const addDays = (iso, n) => new Date(new Date(iso + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const VACC = [['Tetanus / Diphtherie (Td)', 10], ['Tetanus / Diphtherie / Keuchhusten (Tdap)', 10], ['Grippe (Influenza)', 1], ['COVID-19', 1], ['FSME (Zecken)', 5], ['Pneumokokken', 0], ['Gürtelrose (Herpes zoster)', 0], ['Hepatitis A', 0], ['Hepatitis B', 0], ['Masern / Mumps / Röteln (MMR)', 0], ['HPV', 0], ['Polio', 0], ['RSV', 0], ['Tollwut', 0], ['Typhus', 3], ['Gelbfieber', 0]];
function vaccCard() {
  const vs = byType('vacc').sort((a, b) => b.date.localeCompare(a.date));
  return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, '💉 Impfungen'), h('button', { class: 'small', onclick: () => editVacc() }, '+ Impfung')),
    h('p', { class: 'small muted' }, 'Mit Auffrischung legt die App automatisch eine Erinnerung unter „Termine“ an. Tipp: Impfpass abfotografieren (Dokumente → Scannen).'),
    vs.length ? h('ul', { class: 'small' }, vs.map((v) => h('li', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); editVacc(v); } }, v.name), ` – ${de(v.date)}${v.years ? ' · auffrischen ' + de(addYears(v.date, v.years)) : ''}`))) : h('p', { class: 'small' }, 'Noch keine Impfungen eingetragen.'));
}
async function editVacc(v = null) {
  const x = v ? { ...v } : { id: S.uid(), type: 'vacc', name: '', date: today(), years: 0, note: '', createdAt: Date.now() };
  const yI = h('input', { type: 'number', min: 0, max: 30, value: x.years || 0, oninput: (e) => { x.years = +e.target.value || 0; } });
  const dl = h('datalist', { id: 'vacc-list' }, VACC.map(([n]) => h('option', { value: n })));
  const nI = h('input', { list: 'vacc-list', value: x.name, placeholder: 'z. B. Tetanus', oninput: (e) => { x.name = e.target.value; const m = VACC.find(([n]) => n === x.name); if (m) { x.years = m[1]; yI.value = m[1]; } } });
  const res = await modal(v ? 'Impfung bearbeiten' : 'Impfung eintragen', h('div', {}, dl,
    h('label', { class: 'field' }, h('span', {}, 'Impfung'), nI),
    h('label', { class: 'field' }, h('span', {}, 'Datum'), h('input', { type: 'date', value: x.date, oninput: (e) => { x.date = e.target.value; } })),
    h('label', { class: 'field' }, h('span', {}, 'Auffrischen nach … Jahren (0 = keine Erinnerung)'), yI),
    h('p', { class: 'small muted' }, 'Vorschlag nach STIKO-Empfehlung (Stand Dezember 2026): Tetanus/Diphtherie alle 10 Jahre, Grippe jährlich ab 60. FSME: nach Grundimmunisierung erst nach 3, dann alle 5 Jahre (ab 60 alle 3). Ob und wann aufgefrischt wird, entscheidet die Ärztin/der Arzt.'),
    h('label', { class: 'field' }, h('span', {}, 'Notiz (z. B. Impfstoff, Arzt)'), h('input', { value: x.note || '', oninput: (e) => { x.note = e.target.value; } }))),
  [...(v ? [{ label: 'Löschen', cls: 'danger', fn: () => 'del' }] : []), { label: 'Speichern', fn: () => (x.name && x.date ? true : (toast('Impfung und Datum angeben.'), false)) }]);
  if (!res) return;
  for (const r of byType('reminder').filter((r) => r.vaccId === x.id)) await remove(r);
  if (res === 'del') { await remove(v); render(); return; }
  await save(x);
  if (x.years) await save({ id: S.uid(), type: 'reminder', vaccId: x.id, title: `Impfung auffrischen: ${x.name}`, neutralTitle: 'Arzttermin vereinbaren', date: addYears(x.date, x.years), time: '', repeat: 'none', note: 'Impfpass mitnehmen.', createdAt: Date.now() });
  toast(x.years ? `Gespeichert. Erinnerung zum ${de(addYears(x.date, x.years))} angelegt.` : 'Gespeichert.');
  render();
}
// Gesetzliche Früherkennung laut G-BA-Übersicht (geprüft 11.12.2026: g-ba.de/themen/methodenbewertung/frueherkennungsuntersuchungen/)
const VORSORGE = [
  { key: 'checkup', t: 'Gesundheits-Check-up (Hausarzt)', from: 35, every: 3, def: true, info: 'ab 35 alle 3 Jahre; zwischen 18 und 34 einmalig' },
  { key: 'checkup18', t: 'Gesundheits-Check-up einmalig (18–34 Jahre)', from: 18, to: 34, every: 0, def: true, info: 'einmal zwischen 18 und 34' },
  { key: 'haut', t: 'Hautkrebs-Screening', from: 35, every: 2, def: true, info: 'ab 35 alle 2 Jahre' },
  { key: 'zahn', t: 'Zahnarzt-Kontrolle (Bonusheft)', from: 0, every: 1, def: true, info: 'einmal pro Kalenderjahr – keine Früherkennung im engeren Sinn, aber wichtig fürs Bonusheft (höherer Zuschuss bei Zahnersatz)' },
  { key: 'hep', t: 'Hepatitis-B- und -C-Test (Blut)', from: 35, every: 0, def: true, info: 'ab 35 einmalig, meist zusammen mit dem Check-up' },
  { key: 'darm', t: 'Darmkrebs-Früherkennung (Stuhltest / Darmspiegelung)', from: 50, every: 2, def: true, info: 'ab 50: Stuhltest alle 2 Jahre oder Darmspiegelung (2× im Abstand von 10 Jahren)' },
  { key: 'zervix', t: 'Gebärmutterhalskrebs-Früherkennung (für Frauen)', from: 20, to: 34, every: 1, def: false, info: '20–34 jährlich (Abstrich)' },
  { key: 'zervix35', t: 'Gebärmutterhalskrebs-Früherkennung (für Frauen)', from: 35, every: 3, def: false, info: 'ab 35 alle 3 Jahre (Ko-Test: Abstrich + HPV-Test)' },
  { key: 'brust', t: 'Brustkrebs-Früherkennung, Tastuntersuchung (für Frauen)', from: 30, every: 1, def: false, info: 'ab 30 jährlich' },
  { key: 'lunge', t: 'Lungenkrebs-Früherkennung, Niedrigdosis-CT (nur langjährige Raucher/Ex-Raucher)', from: 50, to: 75, every: 1, def: false, info: '50–75 jährlich, nur für langjährige aktive oder ehemalige Raucher' },
  { key: 'mammo', t: 'Mammographie-Screening (für Frauen)', from: 50, to: 75, every: 2, def: false, info: '50–75 alle 2 Jahre (Einladung kommt per Post)' },
  { key: 'prostata', t: 'Prostata-/Genital-Untersuchung (für Männer)', from: 45, every: 1, def: false, info: 'ab 45 jährlich' },
  { key: 'aorta', t: 'Ultraschall Bauchschlagader (für Männer)', from: 65, every: 0, def: false, info: 'ab 65 einmalig' },
];
async function vorsorgeDialog() {
  const p = profile();
  const age = p.birthDate ? Math.floor((Date.now() - new Date(p.birthDate)) / 31557600000) : null;
  const list = VORSORGE.filter((v) => age == null || (age >= v.from - 1 && (v.to == null || age <= v.to)));
  const sel = Object.fromEntries(list.map((v) => [v.key, { on: v.def, last: '' }]));
  const ok = await modal('Vorsorge-Erinnerungen', h('div', {},
    h('p', { class: 'small muted' }, (age == null ? 'Tipp: Mit Geburtsdatum im Profil zeigt die App nur, was für dein Alter gilt. ' : `Passend für ${age} Jahre. `) + 'Diese Untersuchungen bezahlt die gesetzliche Krankenkasse (Quelle: Übersicht des Gemeinsamen Bundesausschusses, g-ba.de, geprüft Dezember 2026). Trag ein, wann du zuletzt dort warst; die App rechnet aus, wann es wieder fällig ist.'),
    ...list.map((v) => h('div', { class: 'card' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.def, onchange: (e) => { sel[v.key].on = e.target.checked; } }), h('strong', {}, v.t)),
      h('div', { class: 'small muted' }, v.info),
      h('label', { class: 'field' }, h('span', {}, 'Zuletzt am (leer = weiß nicht / noch nie)'), h('input', { type: 'date', oninput: (e) => { sel[v.key].last = e.target.value; } }))))),
  [{ label: 'Erinnerungen anlegen', fn: () => true }]);
  if (!ok) return;
  const st = settings();
  const made = [];
  for (const v of list) {
    if (!sel[v.key].on) continue;
    for (const r of byType('reminder').filter((r) => r.vorsorge === v.key)) await remove(r);
    const last = sel[v.key].last;
    if (last && !v.every) continue; // einmalige Untersuchung schon erledigt
    let due = last ? addYears(last, v.every) : addDays(today(), 14);
    if (due < today()) due = addDays(today(), 7);
    const r = { id: S.uid(), type: 'reminder', vorsorge: v.key, title: `Vorsorge: ${v.t}`, neutralTitle: 'Arzttermin vereinbaren', date: due, time: '', repeat: v.every ? 'yearly' : 'none', interval: v.every, note: `${v.info}. Termin vereinbaren.`, createdAt: Date.now() };
    await save(r); made.push(r);
  }
  render();
  if (!made.length) { toast('Keine neue Erinnerung nötig.'); return; }
  if (await confirmBox('Erinnerungen angelegt', `${made.length} Vorsorge-Erinnerung(en) stehen jetzt unter „Termine“. Gleich als Kalenderdatei exportieren?`, 'Ja, exportieren', 'primary'))
    await shareOrDownload(new Blob([buildICS(made, { neutral: st.neutralIcs })], { type: 'text/calendar' }), 'vorsorge-erinnerungen.ics');
}

// ---------------- Mehr ----------------
async function makeSummary(opts) {
  const p = profile();
  const docs = byType('doc').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const icd = []; const seenIcd = new Set();
  const labs = new Map();
  for (const d of docs) {
    const a = analyze(d.text || '', kb);
    for (const c of a.icd) if (!seenIcd.has(c.code) && c.zusatz !== 'ausgeschlossen') { seenIcd.add(c.code); icd.push({ code: c.code, zusatz: c.zusatz, text: c.common || c.chapter, src: `${d.title} (${de(d.date)})` }); }
    for (const l of a.labs) if (!labs.has(l.key)) labs.set(l.key, { ...l, date: d.date }); // neuester Wert je Laborwert
  }
  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  return summaryPDF({
    p: { name: [p.firstName, p.lastName].filter(Boolean).join(' '), birthDate: p.birthDate, address: [p.street, [p.zip, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', '), insurer: p.insurer, insuranceNo: opts.insurance ? p.insuranceNo : '', bloodType: p.bloodType, emergency: p.emergency },
    allergies: p.allergies || '', diagnoses: (p.diagnoses || '').split('\n').map((x) => x.trim()).filter(Boolean), icd: icd.slice(0, 25), surgeries: p.surgeries || '', implants: p.implants || '', livingWill: p.livingWill || '', poa: p.poa || '', organDonation: p.organDonation || '',
    vaccs: byType('vacc').sort((a, b) => b.date.localeCompare(a.date)).map((v) => ({ ...v, next: v.years ? addYears(v.date, v.years) : '' })),
    meds: activeMeds(), labs: [...labs.values()].filter((l) => l.status === 'hoch' || l.status === 'niedrig').slice(0, 20),
    docs: docs.filter((d) => d.category !== 'Notiz' && d.category !== 'Recherche').slice(0, opts.docCount),
    contacts: byType('contact').filter((c) => !/Apotheke|Sonstiges/.test(c.role)),
    symptoms: byType('diary').filter((x) => x.date >= since).sort((a, b) => b.date.localeCompare(a.date)),
  });
}
async function summaryDialog() {
  const o = { insurance: true, docCount: 12 };
  const ok = await modal('Gesundheits-Zusammenfassung', h('div', {},
    h('p', { class: 'small muted' }, 'Fasst Profil, Diagnosen, Allergien, Medikamente, zuletzt auffällige Laborwerte, wichtige Unterlagen und Kontakte auf 1–3 Seiten zusammen – z. B. für Krankenhaus, Notaufnahme oder neue Ärzte. Wird jedes Mal aus deinen aktuellen Daten erstellt.'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.insurance, onchange: (e) => { o.insurance = e.target.checked; } }), 'Versichertennummer aufdrucken'),
    h('label', { class: 'field' }, h('span', {}, 'Wie viele Unterlagen auflisten?'), h('select', { onchange: (e) => { o.docCount = +e.target.value; } }, [5, 12, 25, 50].map((n) => h('option', { value: n, selected: n === o.docCount }, n))))),
  [{ label: 'PDF erstellen', fn: () => true }]);
  if (ok) shareOrDownload(await makeSummary(o), `Gesundheits-Zusammenfassung_${today()}.pdf`);
}

// ---------------- Notfall-Infokarte ----------------
const medStamp = () => activeMeds().map((m) => [m.name, m.dose, m.schedule].join('/')).sort().join('|');
function emergencyOutdated() {
  const st = settings();
  if (!st.notfallStand) return '';
  const age = (Date.now() - new Date(st.notfallStand).getTime()) / 86400000;
  if (st.notfallMeds !== medStamp()) return 'Medikamente haben sich seit dem letzten Druck geändert – bitte neu drucken.';
  if (age > 180) return 'Letzter Druck ist über ein halbes Jahr alt – bitte prüfen und neu drucken.';
  return '';
}
async function emergencyCard() {
  const p = profile();
  const crit = (m) => {
    const k = kbMed(m);
    if (!k) return '';
    if ((k.g || []).includes('antikoagulans')) return 'Blutverdünner';
    if ((k.g || []).includes('thrombozytenhemmer')) return 'Blutverdünner (Plättchenhemmer)';
    if (k.n === 'Insulin') return 'Insulin';
    return '';
  };
  const gp = byType('contact').find((c) => /^Hausarzt/.test(c.role));
  const em = byType('contact').find((c) => c.role === 'Notfallkontakt');
  const blob = await emergencyCardPDF({
    p: { name: [p.firstName, p.lastName].filter(Boolean).join(' '), birthDate: p.birthDate, bloodType: p.bloodType },
    allergies: p.allergies || '', diagnoses: (p.diagnoses || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8),
    meds: activeMeds().map((m) => ({ name: m.name, dose: m.dose, schedule: m.schedule, crit: crit(m) })).sort((a, b) => (b.crit ? 1 : 0) - (a.crit ? 1 : 0)),
    implants: p.implants || '', livingWill: p.livingWill || '', poa: p.poa || '', organDonation: p.organDonation || '',
    emergency: p.emergency || (em ? [em.name, em.phone].filter(Boolean).join(', ') : ''),
    doctor: p.gp || (gp ? [gp.name, gp.phone].filter(Boolean).join(', ') : ''),
  });
  const st = settings(); st.notfallStand = today(); st.notfallMeds = medStamp(); await save(st);
  await shareOrDownload(blob, `Notfall-Information_${today()}.pdf`);
  render();
}

// ---------------- Laborverlauf ----------------
function labTrendData() {
  const docs = byType('doc').filter((d) => d.date);
  const rows = new Map(); const dates = new Set();
  for (const d of docs) for (const l of analyze(d.text || '', kb).labs) {
    dates.add(d.date);
    if (!rows.has(l.key)) rows.set(l.key, { name: l.name, unit: l.unit, norm: '', vals: {}, order: rows.size });
    const r = rows.get(l.key);
    if (!r.vals[d.date] || d.date) r.vals[d.date] = { raw: l.raw, status: l.status, doc: d.id };
    if (l.lo == null) { if (!r.norm) r.norm = 'Bereich deines Labors'; }
    else if (l.refSrc === 'Normbereich laut Dokument' || !r.norm || r.norm === 'Bereich deines Labors') r.norm = `${String(l.lo).replace('.', ',')}–${l.hi === Infinity ? '…' : String(l.hi).replace('.', ',')}${l.refSrc === 'Normbereich laut Dokument' ? '' : ' (Richtwert)'}`;
  }
  return { dates: [...dates].sort(), rows: [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')) };
}
function laborView() {
  const z = labTrendData();
  if (!z.rows.length) return h('section', {}, back(), h('h2', {}, 'Laborwerte im Verlauf'), h('div', { class: 'empty' }, 'Noch keine Laborwerte erkannt. Scanne oder importiere einen Laborbefund.'));
  return h('section', {}, back(), h('h2', {}, 'Laborwerte im Verlauf'),
    h('p', { class: 'small muted' }, 'Automatisch aus deinen Befunden gelesen (Datum = Briefdatum). ▲ hoch, ▼ niedrig. Tippe auf einen Wert, um den Befund zu öffnen.'),
    h('div', { class: 'row wrap' }, h('button', { class: 'primary', onclick: async () => { const p = profile(); shareOrDownload(await labTrendPDF({ ...z, person: [p.firstName, p.lastName].filter(Boolean).join(' ') }), `Laborverlauf_${today()}.pdf`); } }, '📄 Als PDF')),
    h('div', { class: 'scrollx' }, h('table', { class: 'tbl' },
      h('tr', {}, h('th', {}, 'Wert'), z.dates.map((d) => h('th', {}, de(d))), h('th', {}, 'Norm')),
      z.rows.map((r) => h('tr', {}, h('td', {}, r.name, r.unit ? h('div', { class: 'small muted' }, r.unit) : null),
        z.dates.map((d) => { const v = r.vals[d]; return h('td', { class: v ? v.status : '' }, v ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); go('doc', v.doc); } }, v.raw + (v.status === 'hoch' ? ' ▲' : v.status === 'niedrig' ? ' ▼' : '')) : ''); }),
        h('td', { class: 'small' }, r.norm))))));
}

function mehrView() {
  const tile = (v, icon, title, sub) => h('button', { class: 'card tile', onclick: () => go(v) }, h('span', { class: 'ti' }, icon), h('div', {}, h('strong', {}, title), h('div', { class: 'small muted' }, sub)));
  return h('section', {},
    h('button', { class: 'card tile highlight', onclick: summaryDialog }, h('span', { class: 'ti' }, '🩺'), h('div', {}, h('strong', {}, 'Gesundheits-Zusammenfassung drucken'), h('div', { class: 'small muted' }, 'Für Krankenhaus, Notaufnahme oder neue Ärzte – immer aktuell'))),
    h('button', { class: 'card tile', onclick: emergencyCard }, h('span', { class: 'ti' }, '🆘'), h('div', {}, h('strong', {}, 'Notfall-Infokarte drucken'), h('div', { class: 'small muted' }, settings().notfallStand ? `Zuletzt gedruckt am ${de(settings().notfallStand)}` : '1 Seite für Ersthelfer + Karte für die Geldbörse'), emergencyOutdated() ? h('div', { class: 'small warn' }, '⚠ ' + emergencyOutdated()) : null)),
    h('button', { class: 'card tile', onclick: async () => shareOrDownload(await rescuePagePDF({ stickName: (await Stick.configured()) ? await Stick.name() : '', lastBackup: settings().lastBackup }), 'Notfall-Anleitung.pdf') }, h('span', { class: 'ti' }, '📄'), h('div', {}, h('strong', {}, 'Notfall-Anleitung drucken'), h('div', { class: 'small muted' }, 'Was tun bei neuem Tablet, vergessenem Passwort, verlorenem Stick'))),
    tile('profil', '👤', 'Profil & Vorerkrankungen', 'Für Laufzettel und Anonymisierung'),
    tile('notizblock', '📝', 'Notizblock', `${byType('memo').length} Notizen · schreiben, Zettel fotografieren, diktieren`),
    tile('kontakte', '📇', 'Wichtige Kontakte', `${byType('contact').length} Einträge · Hausarzt, Kliniken, Kasse, Notfall`),
    tile('labor', '🧪', 'Laborwerte im Verlauf', 'Tabelle über alle Befunde, auch als PDF'),
    tile('meds', '💊', 'Meine Medikamente', `${activeMeds().length} aktuell · Verlauf · Plan einlesen · Wechselwirkungs-Check`),
    tile('tagebuch', '📓', 'Beschwerde-Tagebuch', `${byType('diary').length} Einträge`),
    tile('wissen', '📚', 'Wissen & Begriffe', 'Nachschlagen, eigene Einträge, Updates'),
    tile('recherche', '🌐', 'Internet-Recherche', 'Freitext anonymisieren und Antwort zurückholen'),
    tile('epa', '🏥', 'Daten aus der ePA übernehmen', 'Schritt-für-Schritt-Anleitung'),
    tile('sicherung', '💾', 'Sicherung & Austausch', 'Verschlüsselt exportieren / importieren'),
    tile('einstellungen', '⚙️', 'Sicherheit & Einstellungen', 'Auto-Sperre, Passwort, Löschen'),
    tile('info', 'ℹ️', 'Datenschutz & Hilfe', 'Wie die App deine Daten schützt'),
    tile('about', '🍀', 'Über diese App', 'Wer sie gemacht hat · Ansprechpartner bei Fragen und Fehlern'));
}
const back = () => h('button', { class: 'link', onclick: () => go('mehr') }, '← Mehr');

function profilView() {
  const p = { ...profile() };
  const f = (k, label, attrs = {}, tag = 'input') => h('label', { class: 'field' }, h('span', {}, label), h(tag, { ...attrs, value: p[k] || '', oninput: (e) => { p[k] = e.target.value; }, onchange: async () => { p.id = 'profile'; p.type = 'profile'; await save(p); } }));
  return h('section', {}, back(), h('h2', {}, 'Profil'),
    h('p', { class: 'muted small' }, 'Bleibt verschlüsselt auf dem Gerät. Wird genutzt, um diese Angaben beim Anonymisieren sicher zu entfernen und – wenn gewünscht – auf den Laufzettel zu schreiben.'),
    h('div', { class: 'card' }, h('div', { class: 'grid2' }, f('firstName', 'Vorname'), f('lastName', 'Nachname')),
      h('div', { class: 'grid2' }, f('birthDate', 'Geburtsdatum', { type: 'date' }), f('phone', 'Telefon')),
      h('label', { class: 'field' }, h('span', {}, 'Geschlecht (für die richtigen Labor-Richtwerte – einige sind für Frauen und Männer verschieden)'),
        h('select', { onchange: async (e) => { p.sex = e.target.value; p.id = 'profile'; p.type = 'profile'; await save(p); } },
          [['', '– keine Angabe –'], ['w', 'weiblich'], ['m', 'männlich']].map(([v, l]) => h('option', { value: v, selected: (p.sex || '') === v }, l)))),
      f('street', 'Straße und Hausnummer'), h('div', { class: 'grid2' }, f('zip', 'PLZ'), f('city', 'Ort')), f('email', 'E-Mail'),
      h('div', { class: 'grid2' }, f('insurer', 'Krankenkasse'), f('insuranceNo', 'Versichertennummer')),
      f('gp', 'Hausarzt / Hausärztin'), f('emergency', 'Notfallkontakt'),
      f('extraTerms', '🕶 Immer schwärzen: Namen und Wörter, die beim Anonymisieren IMMER ersetzt werden (Komma-getrennt). Auch falsch erkannte Schreibweisen wie „Mül1er“ werden gefunden.', { placeholder: 'z. B. Müller, Name des Partners, Arbeitgeber, Wohnort' })),
    h('div', { class: 'card' }, f('diagnoses', 'Bekannte Diagnosen / Vorerkrankungen (eine pro Zeile)', { rows: 4 }, 'textarea'), f('allergies', 'Allergien / Unverträglichkeiten', { rows: 2 }, 'textarea'),
      f('surgeries', 'Operationen / Krankenhausaufenthalte (eine pro Zeile, z. B. „03/2024 Knie-OP, Klinikum X“)', { rows: 3 }, 'textarea'),
      f('bloodType', 'Blutgruppe'), f('implants', 'Implantate / Schrittmacher / Stents', { rows: 2 }, 'textarea')),
    h('div', { class: 'card' }, h('strong', {}, 'Patientenverfügung, Vollmacht, Organspende'),
      h('p', { class: 'small muted' }, 'Wichtig, falls du selbst nicht ansprechbar bist – auch in jungen Jahren. Notiere, ob es das Dokument gibt, wo es liegt und wer bevollmächtigt ist.'),
      f('livingWill', 'Patientenverfügung (vorhanden? wo liegt sie?)', { rows: 2 }, 'textarea'),
      f('poa', 'Vorsorgevollmacht / Betreuungsverfügung (wer, Telefon, wo liegt sie?)', { rows: 2 }, 'textarea'),
      f('organDonation', 'Organspende (Ja / Nein / nur bestimmte Organe; Ausweis oder Organspende-Register?)', { rows: 2 }, 'textarea')),
    h('button', { class: 'primary', onclick: async () => { p.id = 'profile'; p.type = 'profile'; await save(p); toast('Gespeichert.'); } }, 'Speichern'),
    vaccCard());
}

let medTab = 'aktuell';
let medRange = { from: '', to: '' };
const kbMed = (m) => findMeds(m.name, kb.meds)[0];
function interCard(list, title) {
  const inter = interactionsFor(list.map(kbMed).filter(Boolean));
  return inter.length ? h('div', { class: 'card warnbox' }, h('strong', {}, title), h('ul', {}, inter.map((i) => h('li', {}, i.msg, qb(i), h('div', { class: 'small muted' }, i.between.join(' + ')))))) : null;
}
function medCard(m, active) {
  const k = kbMed(m);
  return h('div', { class: 'card' + (active ? '' : ' faded') },
    h('div', { class: 'row between' }, h('strong', {}, m.name), h('span', { class: 'chip' }, m.schedule || '')),
    h('div', { class: 'small muted' }, [m.dose, m.reason, m.since && 'seit ' + de(m.since), m.until && 'abgesetzt ' + de(m.until)].filter(Boolean).join(' · ')),
    active && k ? tipLine(k) : null,
    active ? (k ? h('div', { class: 'small' }, h('b', {}, 'Beachten: '), k.b, qb(k)) : h('div', { class: 'small muted' }, 'Kein Grundwissen hinterlegt – unter „Wissen“ ergänzen.')) : null,
    (m.history || []).length ? h('details', { class: 'small' }, h('summary', {}, `Änderungen (${m.history.length})`), h('ul', {}, m.history.map((x) => h('li', {}, `${de(x.date)}: vorher ${[x.dose, x.schedule].filter(Boolean).join(', ') || '–'}${x.src ? ' (' + x.src + ')' : ''}`)))) : null,
    m.note ? h('div', { class: 'small' }, m.note) : null,
    h('div', { class: 'row wrap' }, h('button', { class: 'small', onclick: () => editMed(m) }, 'Bearbeiten'),
      active ? h('button', { class: 'small', onclick: () => medReminder(m) }, '⏰ Einnahme-Erinnerung') : null,
      active ? h('button', { class: 'small', onclick: async () => { const d = await modal('Abgesetzt seit', h('input', { type: 'date', id: 'untilI', value: today() }), [{ label: 'Absetzen', fn: () => $('#untilI').value || today() }]); if (d) { m.until = d; await save(m); render(); } } }, '⏹ Abgesetzt')
        : h('button', { class: 'small', onclick: async () => { delete m.until; await save(m); render(); } }, '↩ Wieder aufnehmen'),
      h('button', { class: 'small danger', onclick: async () => { if (await confirmBox('Medikament löschen?', 'Es verschwindet auch aus dem Verlauf. Wenn du es nur nicht mehr nimmst, tippe besser auf „Abgesetzt“.', 'Löschen')) { await remove(m); render(); } } }, 'Löschen')));
}
// Verlauf: welche Medikamente liefen in einem Zeitraum gleichzeitig? (Wechselwirkungen auch rückblickend)
function medTimeline(all) {
  const from = medRange.from || all.map((m) => m.since).filter(Boolean).sort()[0] || today();
  const to = medRange.to || today();
  const inRange = all.filter((m) => (!m.since || m.since <= to) && (!m.until || m.until >= from));
  const span = Math.max(1, (new Date(to) - new Date(from)) / 86400000);
  const pos = (iso) => Math.min(100, Math.max(0, ((new Date(iso) - new Date(from)) / 86400000) / span * 100));
  return h('div', {},
    h('p', { class: 'small muted' }, 'Zeitraum wählen: Die App zeigt, welche Medikamente darin genommen wurden, und prüft sie gegeneinander – nur mit hinterlegten Hinweisen (Kennzeichnung geprüft / nicht bestätigt).'),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, 'Von'), h('input', { type: 'date', value: from, onchange: (e) => { medRange.from = e.target.value; render(); } })),
      h('label', { class: 'field' }, h('span', {}, 'Bis'), h('input', { type: 'date', value: to, onchange: (e) => { medRange.to = e.target.value; render(); } }))),
    inRange.length ? h('div', { class: 'card timeline' }, inRange.sort((a, b) => (a.since || '').localeCompare(b.since || '')).map((m) => {
      const l = m.since ? pos(m.since) : 0, r = m.until ? pos(m.until) : 100;
      return h('div', { class: 'tl-row' }, h('div', { class: 'tl-name small' }, `${m.name}${m.dose ? ' ' + m.dose : ''}`),
        h('div', { class: 'tl-track' }, h('div', { class: 'tl-bar' + (isActiveMed(m) ? '' : ' off'), style: `left:${l}%;width:${Math.max(2, r - l)}%`, title: `${m.since ? de(m.since) : 'unbekannt'} – ${m.until ? de(m.until) : 'heute'}` })));
    }), h('div', { class: 'row between small muted' }, h('span', {}, de(from)), h('span', {}, de(to)))) : h('div', { class: 'empty' }, 'In diesem Zeitraum keine Medikamente eingetragen.'),
    interCard(inRange, '⚠️ Mögliche Wechselwirkungen im gewählten Zeitraum'),
    h('p', { class: 'small muted' }, 'Ohne „Seit“-Datum gilt ein Medikament als schon immer genommen. Datum unter „Bearbeiten“ nachtragen, dann wird der Verlauf genauer.'));
}
function medsView() {
  const all = byType('med');
  const act = all.filter((m) => isActiveMed(m));
  const old = all.filter((m) => !isActiveMed(m)).sort((a, b) => b.until.localeCompare(a.until));
  const tabs = [['aktuell', `Aktuell (${act.length})`], ['verlauf', 'Verlauf'], ['abgesetzt', `Abgesetzt (${old.length})`]];
  return h('section', {}, back(), h('h2', {}, 'Meine Medikamente'),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => editMed() }, '+ Medikament'),
      h('button', { onclick: () => { scanMode = 'medplan'; go('scan'); } }, '📷 Plan fotografieren'),
      h('button', { onclick: importMedPlanFile }, '📄 Plan/Liste als PDF oder Bild'),
      act.length ? h('button', { onclick: medReminders }, '⏰ Einnahme-Erinnerungen') : null,
      act.length ? h('button', { onclick: travelPlan }, '🧳 Tablettenplan / Reise') : null,
      act.length ? h('button', { onclick: pharmacyCheck }, '🏪 Apotheken-Rückfrage (PDF)') : null),
    h('p', { class: 'small muted' }, 'Plan einlesen geht mit und ohne Code: bundeseinheitlicher Medikationsplan, Klinik-Entlassplan, Ausdruck oder PDF aus der Kassen-App/ePA. Jeder erkannte Eintrag wird dir vor der Übernahme gezeigt und mit deiner bisherigen Liste verglichen.'),
    h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: medTab === k ? 'on' : '', onclick: () => { medTab = k; render(); } }, l))),
    medTab === 'verlauf' ? medTimeline(all)
      : medTab === 'abgesetzt' ? h('div', {}, old.map((m) => medCard(m, false)), old.length ? null : h('div', { class: 'empty' }, 'Keine abgesetzten Medikamente.'))
        : h('div', {}, interCard(act, '⚠️ Mögliche Wechselwirkungen – bitte ärztlich/in der Apotheke prüfen'), act.map((m) => medCard(m, true)), act.length ? null : h('div', { class: 'empty' }, 'Noch keine Medikamente eingetragen.')));
}
async function editMed(m = null) {
  const x = m ? { ...m } : { id: S.uid(), type: 'med', name: '', dose: '', schedule: '', reason: '', since: '', note: '', createdAt: Date.now() };
  const i = (k, label, attrs = {}) => h('label', { class: 'field' }, h('span', {}, label), h('input', { ...attrs, value: x[k] || '', oninput: (e) => { x[k] = e.target.value; } }));
  const dl = h('datalist', { id: 'medlist' }, kb.meds.map((k) => h('option', { value: k.n })));
  const ok = await modal(m ? 'Medikament bearbeiten' : 'Medikament hinzufügen', h('div', {}, dl,
    i('name', 'Name / Wirkstoff', { list: 'medlist' }), h('div', { class: 'grid2' }, i('dose', 'Stärke', { placeholder: 'z. B. 5 mg' }), i('schedule', 'Einnahme', { placeholder: 'z. B. 1-0-1' })),
    i('reason', 'Wofür'), h('div', { class: 'grid2' }, i('since', 'Seit', { type: 'date' }), i('until', 'Abgesetzt am (leer = nehme ich noch)', { type: 'date' })), i('note', 'Notiz')),
  [{ label: 'Speichern', fn: () => !!x.name }]);
  if (!ok) return;
  if (!x.until) delete x.until;
  if (m && (m.dose !== x.dose || m.schedule !== x.schedule)) x.history = [...(m.history || []), { date: today(), dose: m.dose, schedule: m.schedule, src: 'von Hand geändert' }];
  await save(x); render();
}
async function importMedPlanFile() {
  const files = await pickFile('image/*,application/pdf', true);
  if (!files.length) return;
  const blobs = [], srcs = [];
  for (const f of files) {
    const bytes = await readBytes(f);
    const mime = f.type || (f.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    blobs.push({ id: await S.putBlob(bytes, mime), mime, name: f.name });
    srcs.push({ kind: mime === 'application/pdf' ? 'pdf' : 'img', bytes, mime });
  }
  const d = await newDoc({ title: 'Medikationsplan ' + new Date().toLocaleDateString('de-DE'), category: 'Medikation', blobs, titleEdited: true });
  toast('Plan wird gelesen …', 4000);
  docTab = 'erklaerung'; go('doc', d.id);
  await runOcrForDoc(d, srcs);
  await importMedsFromDoc(getItem(d.id), { fullPlan: true });
}
const medKey = (n) => {
  const t = (n || '').trim();
  const k = findMeds(t, kb.meds)[0] || kb.meds.find((x) => x.n.length >= 5 && t.toLowerCase().startsWith(x.n.toLowerCase()));
  return (k ? k.n : t).toLowerCase();
};
// Erkannte Medikamente vorschlagen und mit der bisherigen Liste vergleichen; nichts ohne Bestätigung übernehmen
async function importMedsFromDoc(d, { fullPlan = false } = {}) {
  if (!d) return;
  const list = d.bmp ? d.bmp.meds.map((m) => ({ ...m })) : parseMedPlan(d.text, kb.meds);
  if (!list.length) { toast('Keine Medikamente erkannt. Du kannst sie unter „Meine Medikamente“ von Hand eintragen.', 4000); return; }
  const all = byType('med');
  const byKey = new Map(all.map((m) => [medKey(m.name), m]));
  for (const m of list) {
    const old = byKey.get(medKey(m.name));
    m.old = old;
    if (!old) { m.state = 'neu'; m.sel = true; }
    else if (!isActiveMed(old)) { m.state = 'abgesetzt'; m.sel = false; }
    else if ((m.dose || '') !== (old.dose || '') || (m.schedule || '') !== (old.schedule || '')) { m.state = 'geändert'; m.sel = true; }
    else { m.state = 'gleich'; m.sel = false; }
  }
  const newKeys = new Set(list.map((m) => medKey(m.name)));
  const missing = all.filter((m) => isActiveMed(m) && !newKeys.has(medKey(m.name))).map((m) => ({ m, sel: false }));
  let isFull = fullPlan || !!d.bmp;
  missing.forEach((x) => { x.sel = isFull; });
  const label = { neu: '🆕 neu', gleich: '＝ unverändert', 'geändert': '✏️ geändert', abgesetzt: '⚠️ war abgesetzt' };
  const inp = (m, k, ph) => h('input', { value: m[k] || '', placeholder: ph, oninput: (e) => { m[k] = e.target.value; } });
  const missBox = h('div', {}, missing.map((x) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.sel, onchange: (e) => { x.sel = e.target.checked; } }), `${x.m.name} ${x.m.dose || ''} – als abgesetzt markieren`)));
  const ok = await modal('Plan prüfen und übernehmen', h('div', {},
    h('p', { class: 'small muted' }, 'Bitte jeden Eintrag mit dem Papier vergleichen und korrigieren – die Erkennung kann sich irren. Einnahme z. B. 1-0-1 (morgens-mittags-abends) oder 1-0-1-0 (mit nachts).'),
    d.bmp && d.bmp.meds.some((m) => /^PZN/.test(m.name)) ? h('p', { class: 'small warn' }, 'Einige Einträge enthalten nur die Pharmazentralnummer (PZN). Bitte den Namen vom Ausdruck abschreiben.') : null,
    list.map((m) => h('div', { class: 'card' + (m.state === 'abgesetzt' ? ' warnbox' : '') },
      h('div', { class: 'row between' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: m.sel, onchange: (e) => { m.sel = e.target.checked; } }), 'Übernehmen'), h('span', { class: 'chip' }, label[m.state])),
      m.old ? h('div', { class: 'small muted' }, `Bisher: ${[m.old.dose, m.old.schedule].filter(Boolean).join(', ') || '–'}${m.old.until ? ` · abgesetzt am ${de(m.old.until)} – nur übernehmen, wenn es wirklich wieder verordnet ist` : ''}`) : null,
      m.unknown ? h('div', { class: 'small warn' }, 'Name nicht im eingebauten Wissen – bitte genau mit dem Papier vergleichen.') : null,
      inp(m, 'name', 'Name'), h('div', { class: 'grid2' }, inp(m, 'dose', 'Stärke'), inp(m, 'schedule', 'Einnahme 1-0-1')), inp(m, 'reason', 'Wofür'),
      m.line ? h('div', { class: 'tiny muted' }, 'Gelesen: ' + m.line) : null)),
    missing.length ? h('div', { class: 'card' }, h('strong', {}, `Nicht (mehr) im neuen Plan: ${missing.length}`),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: isFull, onchange: (e) => { isFull = e.target.checked; missing.forEach((x) => { x.sel = isFull; }); missBox.querySelectorAll('input').forEach((c) => { c.checked = isFull; }); } }), 'Das ist mein kompletter aktueller Plan – fehlende als abgesetzt markieren'),
      missBox) : null),
  [{ label: 'Übernehmen', fn: () => true }]);
  if (!ok) return;
  let n = 0, c = 0, x = 0;
  for (const m of list.filter((y) => y.sel && y.name)) {
    if (m.old) {
      const o = m.old;
      if ((m.dose || '') !== (o.dose || '') || (m.schedule || '') !== (o.schedule || '')) o.history = [...(o.history || []), { date: today(), dose: o.dose, schedule: o.schedule, src: d.title }];
      Object.assign(o, { name: m.name, dose: m.dose || '', schedule: m.schedule || '', reason: m.reason || o.reason || '', source: d.id });
      if (o.until) { delete o.until; o.since = today(); }
      await save(o); c++;
    } else {
      await save({ id: S.uid(), type: 'med', name: m.name, dose: m.dose || '', schedule: m.schedule || '', reason: m.reason || '', since: d.date || today(), note: m.note || '', source: d.id, createdAt: Date.now() });
      n++;
    }
  }
  for (const y of missing.filter((z) => z.sel)) { y.m.until = d.date && d.date <= today() ? d.date : today(); await save(y.m); x++; }
  toast([n && `${n} neu`, c && `${c} aktualisiert`, x && `${x} als abgesetzt markiert`].filter(Boolean).join(', ') || 'Nichts geändert.', 4000);
  medTab = 'aktuell'; go('meds');
}
function medData() {
  return activeMeds().map((m) => {
    const k = findMeds(m.name, kb.meds)[0];
    const asNeeded = /bedarf|b\.\s?b\./i.test(m.schedule || '');
    const sched = asNeeded ? [0, 0, 0, 0] : [...parseSchedule(m.schedule), 0, 0, 0, 0].slice(0, 4);
    return { ...m, k, sched, asNeeded, hint: k ? k.b : '', hintQ: k ? (k.q || (k.src !== 'eingebaut' ? k.src : '')) : '' };
  });
}
function personData() {
  const p = profile();
  return { name: [p.firstName, p.lastName].filter(Boolean).join(' '), birthDate: p.birthDate };
}
async function travelPlan() {
  const x = { title: 'Mein Tablettenplan', from: today(), to: new Date(Date.now() + 13 * 86400000).toISOString().slice(0, 10), reserve: 3, person: true, travel: true };
  const fromI = h('input', { type: 'date', value: x.from, oninput: (e) => { x.from = e.target.value; } });
  const toI = h('input', { type: 'date', value: x.to, oninput: (e) => { x.to = e.target.value; } });
  const quick = (label, days) => h('button', { class: 'small', onclick: () => { x.to = new Date(new Date(x.from).getTime() + (days - 1) * 86400000).toISOString().slice(0, 10); toI.value = x.to; } }, label);
  const ok = await modal('Tablettenplan / Reiseplan', h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Titel'), h('input', { value: x.title, oninput: (e) => { x.title = e.target.value; } })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.travel, onchange: (e) => { x.travel = e.target.checked; } }), 'Für einen Zeitraum / eine Reise (mit Abhak-Liste und benötigter Menge)'),
    h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Von'), fromI), h('label', { class: 'field' }, h('span', {}, 'Bis'), toI)),
    h('div', { class: 'row wrap' }, quick('2 Tage', 2), quick('1 Woche', 7), quick('2 Wochen', 14), quick('3 Wochen', 21), quick('4 Wochen', 28)),
    h('label', { class: 'field' }, h('span', {}, 'Reservetage (für Verspätungen)'), h('input', { type: 'number', min: 0, max: 30, value: x.reserve, oninput: (e) => { x.reserve = +e.target.value || 0; } })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.person, onchange: (e) => { x.person = e.target.checked; } }), 'Name und Geburtsdatum aufdrucken')),
  [{ label: 'PDF erstellen', fn: () => (x.travel && x.to < x.from ? (toast('„Bis“ liegt vor „Von“.'), false) : true) }]);
  if (!ok) return;
  const meds = medData();
  const travelHints = [];
  meds.filter((m) => /sonne/i.test(m.hint)).forEach((m) => travelHints.push(`${m.name}: erhöhte Sonnenempfindlichkeit – guten Sonnenschutz verwenden.`));
  meds.filter((m) => /insulin|glutid|semaglutid|tirzepatid/i.test(m.name + ' ' + (m.k?.n || ''))).forEach((m) => travelHints.push(`${m.name}: Kühlung beachten (Kühltasche), nicht ins aufgegebene Gepäck.`));
  const inter = interactionsFor(meds.map((m) => m.k).filter(Boolean)).map((i) => `${i.between.join(' + ')}: ${i.msg}${i.q ? '' : ' (nicht durch Quelle bestätigt)'}`);
  const blob = await medPlanPDF({ title: x.title, from: x.travel ? x.from : '', to: x.travel ? x.to : '', reserve: x.reserve, person: x.person ? personData() : null, allergies: profile().allergies,
    meds: meds.map((m) => ({ name: m.name, dose: m.dose, sched: m.sched, asNeeded: m.asNeeded, reason: m.reason, hint: m.hint, hintQ: m.hintQ })), interactions: inter, travelHints });
  shareOrDownload(blob, x.travel ? `Reiseplan_${x.from}_bis_${x.to}.pdf` : 'Tablettenplan.pdf');
  if (x.travel && await confirmBox('Erinnerungen anlegen?', 'Soll die App für den Zeitraum tägliche Einnahme-Erinnerungen anlegen (als Kalenderdatei exportierbar)?', 'Ja, anlegen', 'primary')) {
    const times = ['08:00', '13:00', '19:00', '22:00'];
    const days = Math.round((new Date(x.to) - new Date(x.from)) / 86400000) + 1;
    for (let i = 0; i < 4; i++) {
      const names = meds.filter((m) => m.sched[i]).map((m) => m.name);
      if (names.length) await save({ id: S.uid(), type: 'reminder', title: `Tabletten ${['morgens', 'mittags', 'abends', 'nachts'][i]}: ${names.join(', ')}`, neutralTitle: 'Erinnerung', date: x.from, time: times[i], repeat: 'daily', count: days, note: '', alarm: 0, createdAt: Date.now() });
    }
    toast('Erinnerungen angelegt – unter „Termine“ in den Kalender exportieren.', 4000);
  }
}
async function medReminders() {
  const meds = medData();
  const st = settings();
  const slots = ['morgens', 'mittags', 'abends', 'nachts'];
  const times = [...(st.medTimes || ['08:00', '13:00', '19:00', '22:00'])];
  const used = [0, 1, 2, 3].filter((i) => meds.some((m) => m.sched[i]));
  if (!used.length) { toast('Bei keinem Medikament sind Einnahmezeiten eingetragen (z. B. 1-0-1). „Bei Bedarf“ bekommt keine Erinnerung.', 5000); return; }
  const x = { forever: true, to: new Date(Date.now() + 27 * 86400000).toISOString().slice(0, 10), alarm: 0 };
  const toI = h('input', { type: 'date', value: x.to, disabled: true, oninput: (e) => { x.to = e.target.value; } });
  const ok = await modal('Einnahme-Erinnerungen', h('div', {},
    h('p', { class: 'small muted' }, 'Die App erstellt aus deinen Medikamenten eine Kalenderdatei. Dein Kalender (z. B. Google Kalender) erinnert dich dann zuverlässig, auch wenn diese App geschlossen ist.'),
    ...used.map((i) => h('label', { class: 'field' }, h('span', {}, `${slots[i][0].toUpperCase() + slots[i].slice(1)}: ${meds.filter((m) => m.sched[i]).map((m) => m.name).join(', ')}`),
      h('input', { type: 'time', value: times[i], oninput: (e) => { times[i] = e.target.value; } }))),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { x.forever = e.target.checked; toI.disabled = x.forever; } }), 'Dauerhaft (ohne Enddatum)'),
    h('label', { class: 'field' }, h('span', {}, 'Sonst bis'), toI),
    h('p', { class: 'small muted' }, st.neutralIcs ? 'Im Kalender steht nur „Erinnerung“, keine Medikamentennamen (änderbar unter „Termine“).' : 'Achtung: Im Kalender stehen die Medikamentennamen. Neutral geht unter „Termine“.')),
  [{ label: 'Erstellen', fn: () => (!x.forever && x.to < today() ? (toast('Enddatum liegt in der Vergangenheit.'), false) : true) }]);
  if (!ok) return;
  st.medTimes = times; await save(st);
  for (const r of byType('reminder').filter((r) => r.fromMeds)) await remove(r);
  const count = x.forever ? 0 : Math.round((new Date(x.to) - new Date(today())) / 86400000) + 1;
  const list = [];
  for (const i of used) {
    const names = meds.filter((m) => m.sched[i]).map((m) => `${m.name}${m.sched[i] !== 1 ? ' (' + String(m.sched[i]).replace('.5', '½').replace(/^0½/, '½') + ')' : ''}`);
    const r = { id: S.uid(), type: 'reminder', fromMeds: true, title: `Tabletten ${slots[i]}: ${names.join(', ')}`, neutralTitle: 'Erinnerung', date: today(), time: times[i], repeat: 'daily', count, note: '', alarm: x.alarm, createdAt: Date.now() };
    await save(r); list.push(r);
  }
  await shareOrDownload(new Blob([buildICS(list, { neutral: st.neutralIcs })], { type: 'text/calendar' }), 'tabletten-erinnerungen.ics');
  toast('Kalenderdatei erstellt. Öffne sie mit deinem Kalender und tippe auf „Importieren“. Danach die Datei in „Downloads“ löschen.', 7000);
}
async function pharmacyCheck() {
  const meds = medData();
  const p = profile();
  const inter = interactionsFor(meds.map((m) => m.k).filter(Boolean));
  const questions = ['Vertragen sich meine Medikamente untereinander?'];
  inter.forEach((i) => questions.push(`Ist die Kombination ${i.between.join(' + ')} bei mir unbedenklich oder muss etwas angepasst werden?`));
  questions.push('Welche rezeptfreien Schmerz-, Erkältungs- oder Magenmittel darf ich zusätzlich nehmen?', 'Muss ich bei Einnahmezeiten oder Abständen (z. B. zu Essen, Milch, anderen Tabletten) etwas beachten?', 'Darf ich die Tabletten teilen oder zerkleinern?');
  if (meds.some((m) => /grapefruit|alkohol/i.test(m.hint))) questions.push('Was muss ich bei Grapefruit und Alkohol beachten?');
  const blob = await pharmacyPDF({ person: personData(), allergies: p.allergies, diagnoses: p.diagnoses,
    meds: meds.map((m) => ({ name: m.name, dose: m.dose, schedule: m.schedule, reason: m.reason, hint: m.hint, hintQ: m.hintQ })),
    interactions: inter, unknown: meds.filter((m) => !m.k).map((m) => m.name), questions });
  shareOrDownload(blob, `Apotheken-Rueckfrage_${today()}.pdf`);
}

// ---------------- Kontakte ----------------
const ROLES = ['Hausarzt/Hausärztin', 'Facharzt/Fachärztin', 'Krankenhaus/Klinik', 'Krankenkasse', 'Apotheke', 'Notfallkontakt', 'Therapie (Physio, Psycho …)', 'Pflegedienst', 'Labor/Radiologie', 'Sonstiges'];
function kontakteView() {
  const cs = byType('contact').sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
  const known = new Set(cs.map((c) => c.name.toLowerCase()));
  const sugg = [...new Set(byType('doc').map((d) => (d.doctor || '').trim()).filter((n) => n && !known.has(n.toLowerCase())))].slice(0, 8);
  return h('section', {}, back(), h('h2', {}, 'Wichtige Kontakte'),
    h('div', { class: 'card warnbox' }, h('strong', {}, 'Im Notfall: 112'), h('div', { class: 'small' }, 'Ärztlicher Bereitschaftsdienst: 116 117 · Giftnotruf: je nach Bundesland (z. B. Berlin 030 19240)')),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => editContact() }, '+ Kontakt'),
      cs.length ? h('button', { onclick: async () => shareOrDownload(await contactsPDF({ person: personData(), allergies: profile().allergies, bloodType: profile().bloodType, contacts: cs, meds: activeMeds().map((m) => `${m.name} ${m.dose || ''} ${m.schedule || ''}`.trim()) }), 'Kontakte_und_Notfallinfos.pdf') }, '📄 Kontaktliste als PDF') : null),
    sugg.length ? h('div', { class: 'card' }, h('strong', {}, 'Aus deinen Dokumenten'), h('p', { class: 'small muted' }, 'Diese Ärzte/Praxen stehen in Dokumenten – antippen zum Anlegen:'),
      h('div', { class: 'row wrap' }, sugg.map((n) => h('button', { class: 'small', onclick: () => editContact({ name: n, role: 'Facharzt/Fachärztin' }) }, '+ ' + n)))) : null,
    cs.length ? cs.map((c) => h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('strong', {}, c.name), h('span', { class: 'chip' }, c.role)),
      c.person ? h('div', { class: 'small' }, c.person) : null,
      c.phone ? h('div', {}, h('a', { href: 'tel:' + c.phone.replace(/[^\d+]/g, '') }, '📞 ' + c.phone)) : null,
      c.email ? h('div', { class: 'small' }, '✉️ ' + c.email) : null,
      c.address ? h('div', { class: 'small muted' }, c.address) : null,
      c.hours ? h('div', { class: 'small muted' }, 'Zeiten: ' + c.hours) : null,
      c.note ? h('div', { class: 'small' }, c.note) : null,
      h('div', { class: 'row' }, h('button', { class: 'small', onclick: () => editContact(c) }, 'Bearbeiten'), h('button', { class: 'small danger', onclick: async () => { await remove(c); render(); } }, 'Löschen')))) : h('div', { class: 'empty' }, 'Noch keine Kontakte. Trage Hausarzt, Krankenkasse, Apotheke und Notfallkontakt ein.'));
}
async function editContact(c = null) {
  const x = c && c.id ? { ...c } : { id: S.uid(), type: 'contact', name: '', role: 'Hausarzt/Hausärztin', person: '', phone: '', email: '', address: '', hours: '', note: '', createdAt: Date.now(), ...(c || {}) };
  const i = (k, label, attrs = {}) => h('label', { class: 'field' }, h('span', {}, label), h('input', { ...attrs, value: x[k] || '', oninput: (e) => { x[k] = e.target.value; } }));
  const ok = await modal(c && c.id ? 'Kontakt bearbeiten' : 'Neuer Kontakt', h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Art'), h('select', { onchange: (e) => { x.role = e.target.value; } }, ROLES.map((r) => h('option', { selected: x.role === r }, r)))),
    i('name', 'Name (Praxis, Klinik, Kasse …)'), i('person', 'Ansprechperson / Fachrichtung'), i('phone', 'Telefon', { type: 'tel' }), i('fax', 'Fax', { type: 'tel' }), i('email', 'E-Mail', { type: 'email' }),
    i('address', 'Adresse'), i('hours', 'Sprechzeiten / Erreichbarkeit'), i('note', 'Notiz (z. B. Patientennummer, Station, Mitgliedsnummer)')),
  [{ label: 'Speichern', fn: () => !!x.name }]);
  if (ok) { await save(x); render(); }
}

async function medReminder(m) {
  const parts = (m.schedule || '').split('-');
  const times = ['08:00', '13:00', '19:00', '22:00'].filter((_, i) => parts[i] && parts[i] !== '0');
  for (const t of times.length ? times : ['08:00']) await save({ id: S.uid(), type: 'reminder', title: `${m.name} ${m.dose || ''} einnehmen`.trim(), neutralTitle: 'Erinnerung', date: today(), time: t, repeat: 'daily', note: m.note || '', alarm: 0, createdAt: Date.now() });
  toast('Tägliche Erinnerung(en) angelegt – unter „Termine“ in den Kalender exportieren.', 4000);
}

function tagebuchView() {
  const list = byType('diary').sort((a, b) => b.date.localeCompare(a.date));
  const x = { date: today(), text: '', severity: '' };
  return h('section', {}, back(), h('h2', {}, 'Beschwerde-Tagebuch'),
    h('div', { class: 'card' },
      h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Datum'), h('input', { type: 'date', value: x.date, oninput: (e) => { x.date = e.target.value; } })),
        h('label', { class: 'field' }, h('span', {}, 'Stärke (0–10)'), h('input', { type: 'number', min: 0, max: 10, oninput: (e) => { x.severity = e.target.value; } }))),
      h('label', { class: 'field' }, h('span', {}, 'Was war heute?'), h('textarea', { rows: 3, placeholder: 'z. B. Kopfschmerz seit dem Aufstehen, nach Ibuprofen besser', oninput: (e) => { x.text = e.target.value; } })),
      h('button', { class: 'primary', onclick: async () => { if (!x.text.trim()) return; await save({ id: S.uid(), type: 'diary', ...x, createdAt: Date.now() }); render(); } }, 'Eintrag speichern')),
    list.map((d) => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, de(d.date)), h('span', {}, d.severity ? `Stärke ${d.severity}/10` : ''),
      h('button', { class: 'small ghost', onclick: async () => { await remove(d); render(); } }, '✕')), h('div', { class: 'pre' }, d.text))));
}

// Wissen: nachschlagen, eigene Einträge, Update-Pakete
let wissenPrefill = null;
function wissenView() {
  const res = h('div', {});
  const search = (q) => {
    res.innerHTML = ''; q = q.trim().toLowerCase();
    if (q.length < 2) { res.append(h('p', { class: 'muted small' }, `Eingebaut: ${kb.terms.length} Begriffe, ${kb.abbr.length} Abkürzungen, ${kb.meds.length} Medikamente, ${LABS.length} Laborwerte · Stand ${KB_VERSION}. Eigene Einträge: ${byType('kb').length}.`)); return; }
    const hit = (x) => [x.t, x.n, ...(x.a || [])].filter(Boolean).some((s) => s.toLowerCase().includes(q)) || (x.e || '').toLowerCase().includes(q);
    const rows = [
      ...kb.terms.filter(hit).map((x) => ['Begriff', x.t, x.e, x]),
      ...kb.abbr.filter(hit).map((x) => ['Abkürzung', x.t, x.e, x]),
      ...kb.meds.filter(hit).map((x) => ['Medikament', x.n, `Wofür: ${x.f}. Beachten: ${x.b}`, x]),
      ...LABS.filter((l) => l.n.some((n) => n.toLowerCase().includes(q))).map((l) => ['Laborwert', l.n.join(' / '), `${l.e} ${l.labOnly ? 'Kein fester Richtwert – es gilt der Bereich deines Labors (stark von der Messmethode abhängig)' : l.w && l.m ? `Richtwert Frauen: ${l.w[0]}–${l.w[1] > 900 ? '…' : l.w[1]} ${l.u}, Männer: ${l.m[0]}–${l.m[1] > 900 ? '…' : l.m[1]} ${l.u}` : `Richtwert: ${l.lo}–${l.hi > 900 ? '…' : l.hi} ${l.u}`}. ${l.H ? l.H + ' ' : ''}${l.L ? l.L : ''}${l.tip ? ' 💡 Empfehlung: ' + l.tip : ''}`, { src: 'eingebaut', q: VERIFIED.lab[l.k] }]),
      ...kb.notes.filter(hit).map((x) => ['Merkhinweis', x.t, x.e, x]),
    ].slice(0, 60);
    if (!rows.length) res.append(h('p', { class: 'muted' }, 'Nichts gefunden – du kannst den Begriff unten selbst ergänzen.'));
    rows.forEach(([k, t, e, src]) => res.append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, t), h('span', { class: 'chip' }, k)), h('div', {}, e), tipLine(src), h('div', {}, qb(src)))));
  };
  setTimeout(() => search(''), 0);
  const own = byType('kb').sort((a, b) => a.t.localeCompare(b.t));
  const kindLabel = { term: 'Begriff', abbr: 'Abkürzung', med: 'Medikament', note: 'Merkhinweis' };
  return h('section', {}, back(), h('h2', {}, 'Wissen & Begriffe'),
    h('input', { type: 'search', placeholder: 'Begriff, Abkürzung, Medikament, Laborwert …', oninput: (e) => search(e.target.value) }), res,
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => editKb(wissenPrefill) }, '+ Eigener Eintrag'),
      h('button', { onclick: importPack }, '⬇️ Update-Paket importieren'),
      own.length ? h('button', { onclick: exportPack }, '⬆️ Eigene Einträge exportieren') : null),
    h('p', { class: 'small muted' }, 'Eigene Einträge werden in allen Erklärungen berücksichtigt. „Merkhinweise“ erscheinen, sobald ihr Stichwort in einem Dokument vorkommt (z. B. Stichwort „Kontrastmittel“ → „Metformin vorher absprechen“). Update-Pakete sind .json-Dateien, die neues Wissen ohne Internet nachrüsten.'),
    own.length ? h('h3', {}, 'Eigene und importierte Einträge') : null,
    own.map((k) => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, k.t), h('span', { class: 'chip' }, kindLabel[k.kind] + (k.src ? ' · ' + k.src : ''))),
      (k.a || []).length ? h('div', { class: 'small muted' }, 'Auch: ' + k.a.join(', ')) : null, h('div', {}, k.e),
      h('div', { class: 'row' }, h('button', { class: 'small', onclick: () => editKb(k) }, 'Bearbeiten'), h('button', { class: 'small danger', onclick: async () => { await remove(k); render(); } }, 'Löschen')))));
}
async function editKb(k) {
  wissenPrefill = null;
  const x = k && k.id ? { ...k } : { id: S.uid(), type: 'kb', kind: (k && k.kind) || 'term', t: (k && k.t) || '', a: [], e: '', g: [], f: '', src: 'eigener Eintrag', createdAt: Date.now() };
  const groups = [...new Set(kb.meds.flatMap((m) => m.g || []))].sort();
  const gsel = h('select', { multiple: true, size: 5 }, groups.map((g) => h('option', { value: g, selected: (x.g || []).includes(g) }, g)));
  const ok = await modal('Wissenseintrag', h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Art'), h('select', { onchange: (e) => { x.kind = e.target.value; } }, [['term', 'Fachbegriff'], ['abbr', 'Abkürzung'], ['med', 'Medikament'], ['note', 'Merkhinweis (Stichwort → Hinweis)']].map(([v, l]) => h('option', { value: v, selected: x.kind === v }, l)))),
    h('label', { class: 'field' }, h('span', {}, 'Begriff / Name / Stichwort'), h('input', { value: x.t, oninput: (e) => { x.t = e.target.value; } })),
    h('label', { class: 'field' }, h('span', {}, 'Andere Schreibweisen / Handelsnamen (Komma-getrennt)'), h('input', { value: (x.a || []).join(', '), oninput: (e) => { x.a = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); } })),
    h('label', { class: 'field' }, h('span', {}, 'Erklärung / Was beachten'), h('textarea', { rows: 4, value: x.e, oninput: (e) => { x.e = e.target.value; } })),
    h('label', { class: 'field' }, h('span', {}, 'Nur Medikament: Wofür'), h('input', { value: x.f || '', oninput: (e) => { x.f = e.target.value; } })),
    h('label', { class: 'field' }, h('span', {}, 'Nur Medikament: Wirkstoffgruppen (für Wechselwirkungs-Check, Mehrfachauswahl)'), gsel)),
  [{ label: 'Speichern', fn: () => { x.g = [...gsel.selectedOptions].map((o) => o.value); return !!(x.t && x.e); } }]);
  if (ok) { await save(x); render(); }
}
async function importPack() {
  const [f] = await pickFile('.json,application/json');
  if (!f) return;
  try {
    const p = JSON.parse(await f.text());
    if (p.app !== 'meine-gesundheit' || p.kind !== 'kb-pack' || !Array.isArray(p.entries)) throw new Error('Kein Wissens-Update-Paket dieser App.');
    const name = String(p.name || f.name).slice(0, 60);
    for (const old of byType('kb').filter((k) => k.src === name)) await remove(old);
    let n = 0;
    for (const e of p.entries) {
      if (!['term', 'abbr', 'med', 'note'].includes(e.kind) || !e.t || !e.e) continue;
      await save({ id: S.uid(), type: 'kb', kind: e.kind, t: String(e.t), a: (e.a || []).map(String), e: String(e.e), f: String(e.f || ''), g: (e.g || []).map(String), src: name, createdAt: Date.now() });
      n++;
    }
    toast(`${n} Einträge aus „${name}“ übernommen.`); render();
  } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 4000); }
}
function exportPack() {
  const entries = byType('kb').map(({ kind, t, a, e, f, g }) => ({ kind, t, a, e, f, g }));
  download(new Blob([JSON.stringify({ app: 'meine-gesundheit', kind: 'kb-pack', name: 'Eigene Einträge', version: today(), entries }, null, 2)], { type: 'application/json' }), 'wissen-eigene-eintraege.json');
}

// Anonyme Zusammenfassung: nur medizinische Inhalte, keine Namen, Adressen, Ärzte, Kliniken; Daten nur Monat/Jahr
function anonSummaryText(opt) {
  const p = profile();
  const extra = [...byType('contact').map((c) => c.name), ...byType('doc').map((d) => d.doctor), p.gp, p.emergency].filter((x) => x && x.length > 2);
  const anon = (t) => anonymize(String(t || ''), { profile: p, enabled: Object.fromEntries(DETECTORS.map((x) => [x.id, true])), extra, map: {} }).text;
  const my = (iso) => (iso ? iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
  const L = [];
  const age = p.birthDate ? Math.floor((Date.now() - new Date(p.birthDate)) / 31557600000) : null;
  L.push('Anonyme Gesundheitsübersicht (selbst zusammengestellt, ohne persönliche Daten)');
  if (age != null) L.push(`Alter: ca. ${Math.round(age / 5) * 5} Jahre`);
  const diag = (p.diagnoses || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const docs = byType('doc').filter((d) => d.category !== 'Recherche').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const icd = new Map();
  for (const d of docs) for (const c of analyze(d.text || '', kb).icd) if (c.zusatz !== 'ausgeschlossen' && !icd.has(c.code)) icd.set(c.code, `${c.code}${c.zusatz ? ' (' + c.zusatz + ')' : ''}: ${c.common || c.chapter}`);
  if (diag.length || icd.size) { L.push('', 'Diagnosen / Vorerkrankungen:'); diag.forEach((x) => L.push('- ' + anon(x))); [...icd.values()].forEach((x) => L.push('- ' + x)); }
  if (p.allergies) L.push('', 'Allergien / Unverträglichkeiten: ' + anon(p.allergies));
  if (p.surgeries) { L.push('', 'Operationen / Klinikaufenthalte:'); p.surgeries.split('\n').filter(Boolean).forEach((x) => L.push('- ' + anon(x))); }
  if (p.implants) L.push('', 'Implantate: ' + anon(p.implants));
  const meds = activeMeds();
  if (meds.length) { L.push('', 'Aktuelle Medikamente:'); meds.forEach((m) => L.push(`- ${m.name}${m.dose ? ' ' + m.dose : ''}${m.schedule ? ', ' + m.schedule : ''}${m.reason ? ' (wegen: ' + anon(m.reason) + ')' : ''}`)); }
  if (opt.labs) {
    const hist = new Map();
    for (const d of docs) for (const l of analyze(d.text || '', kb).labs) { if (!hist.has(l.name)) hist.set(l.name, []); hist.get(l.name).push(`${my(d.date)}: ${l.raw} ${l.unit}${l.status === 'hoch' ? ' (hoch)' : l.status === 'niedrig' ? ' (niedrig)' : ''}`); }
    if (hist.size) { L.push('', `Laborwerte im Verlauf (Normbereich laut Labor in Klammern markiert):`); for (const [n, v] of hist) L.push(`- ${n}: ${v.join('; ')}`); }
  }
  if (opt.symptoms) { const sy = byType('diary').filter((x) => x.date >= new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)); if (sy.length) { L.push('', 'Beschwerden (letzte 30 Tage):'); sy.forEach((x) => L.push(`- ${anon(x.text)}${x.severity ? ' (' + x.severity + '/10)' : ''}`)); } }
  if (opt.question) L.push('', 'Meine Frage: ' + anon(opt.question));
  return L.join('\n');
}
async function anonSummaryDialog() {
  const o = { labs: true, symptoms: true, question: '' };
  const out = h('textarea', { rows: 14 });
  const upd = () => { out.value = anonSummaryText(o); };
  const body = h('div', {},
    h('p', { class: 'small muted' }, 'Enthält nur Diagnosen, Medikamente, Laborwerte und Beschwerden – keine Namen, Geburtsdatum, Adresse, Ärzte oder Kliniken. Datumsangaben nur als Monat/Jahr. Bitte trotzdem vor dem Absenden selbst durchlesen!'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { o.labs = e.target.checked; upd(); } }), 'Laborwerte im Verlauf'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { o.symptoms = e.target.checked; upd(); } }), 'Beschwerden der letzten 30 Tage'),
    h('label', { class: 'field' }, h('span', {}, 'Deine Frage (optional)'), h('textarea', { rows: 2, oninput: (e) => { o.question = e.target.value; upd(); } })),
    out);
  upd();
  await modal('🕶 Anonyme Zusammenfassung fürs Internet', body, [{ label: '📋 Kopieren', fn: async () => { await copyText(out.value); toast('Kopiert – wird nach 60 Sekunden aus der Zwischenablage gelöscht.', 4000); return false; } }]);
}
function rechercheView() {
  const doc = { id: '_recherche', text: '', anonMap: (getItem('recherche-map') || {}).map || {} };
  const st = { enabled: Object.fromEntries(DETECTORS.map((x) => [x.id, x.on])) };
  const inp = h('textarea', { rows: 6, placeholder: 'Beliebigen Text einfügen (z. B. aus einem Arztbrief) …' });
  const out = h('textarea', { rows: 6 });
  const backTa = h('textarea', { rows: 6, placeholder: 'Antwort aus dem Internet hier einfügen …' });
  const res = h('div', { class: 'preview' });
  const saveMap = () => save({ id: 'recherche-map', type: 'anonmap', map: doc.anonMap });
  return h('section', {}, back(), h('h2', {}, 'Internet-Recherche ohne Persönliches'),
    h('div', { class: 'card' }, h('strong', {}, 'Gesamtüberblick anonym teilen'), h('p', { class: 'small muted' }, 'Diagnosen, Medikamente und Laborverlauf als Text ohne persönliche Daten – z. B. um online oder eine KI etwas zu fragen. Die Antwort kannst du unten zurückholen und speichern.'), h('button', { class: 'primary', onclick: anonSummaryDialog }, '🕶 Anonyme Zusammenfassung erstellen')),
    h('p', { class: 'muted small' }, 'Für einzelne Dokumente gibt es das auch direkt im Dokument unter „Anonymisieren“.'),
    inp, h('button', { class: 'primary', onclick: async () => { const r = anonymize(inp.value, { profile: profile(), enabled: st.enabled, map: doc.anonMap }); out.value = r.text; await saveMap(); } }, '🕶 Anonymisieren'),
    out, h('button', { onclick: async () => { await copyText(out.value); toast('Kopiert.'); } }, '📋 Kopieren'),
    h('h3', {}, 'Antwort zurückholen'), backTa,
    h('div', { class: 'row wrap' }, h('button', { onclick: () => { res.textContent = deanonymize(backTa.value, doc.anonMap); } }, 'Zurückübersetzen'),
      h('button', { class: 'primary', onclick: async () => { const d = await newDoc({ title: 'Recherche ' + new Date().toLocaleDateString('de-DE'), category: 'Recherche', text: deanonymize(backTa.value, doc.anonMap) }); go('doc', d.id); } }, 'Als Dokument speichern')),
    res);
}

// ---------------- Sicherung ----------------
async function collect(docsOnly) {
  const list = docsOnly || items.filter((i) => !i.id.startsWith('_'));
  const blobs = {};
  for (const it of list) for (const b of it.blobs || []) { const x = await S.getBlob(b.id); if (x) blobs[b.id] = { mime: x.mime, data: S.b64(x.bytes) }; }
  return { items: list.map((i) => { const c = { ...i }; delete c._ab; return c; }), blobs, exported: new Date().toISOString() };
}
// Einlesen: „ersetzen“ = alles wie in der Sicherung. „zusammenführen“ = pro Eintrag gewinnt der zuletzt geänderte,
// Gelöschtes bleibt gelöscht, doppelt erfasste Dokumente/Medikamente/Kontakte werden erkannt und übersprungen.
const dupKey = (it) => it.type === 'doc' ? 'doc|' + (it.date || '') + '|' + (it.text || '').replace(/\s+/g, ' ').trim().slice(0, 400)
  : it.type === 'med' ? 'med|' + medKey(it.name) + '|' + (it.until ? 'alt' : 'akt')
    : it.type === 'contact' ? 'contact|' + (it.name || '').toLowerCase().trim()
      : it.type === 'vacc' ? 'vacc|' + it.name + '|' + it.date : it.type === 'memo' ? 'memo|' + (it.text || '').trim() : null;
async function restore(data, replace) {
  const stat = { neu: 0, aktualisiert: 0, behalten: 0, doppelt: 0, geloescht: 0 };
  if (replace) {
    for (const it of [...items]) { for (const b of it.blobs || []) await S.deleteBlob(b.id); await S.deleteItem(it.id); }
    items = [];
  }
  const local = new Map(items.map((i) => [i.id, i]));
  const localDup = new Map(items.map((i) => [dupKey(i), i]).filter(([k]) => k && !k.endsWith('|')));
  const tomb = (getItem('tombstones') || { ids: {} }).ids;
  const theirTomb = ((data.items || []).find((i) => i.id === 'tombstones') || { ids: {} }).ids;
  const take = [];
  for (const it of data.items || []) {
    if (it.id === 'tombstones') continue;
    const mine = local.get(it.id);
    if (!replace && tomb[it.id] && tomb[it.id] >= (it.updatedAt || it.createdAt || 0)) { stat.behalten++; continue; } // hier gelöscht
    if (!replace && mine && (mine.updatedAt || 0) >= (it.updatedAt || 0)) { stat.behalten++; continue; } // hier neuer oder gleich
    if (!replace && !mine) { const k = dupKey(it); if (k && !k.endsWith('|') && localDup.has(k)) { stat.doppelt++; continue; } }
    take.push(it);
  }
  // Auf dem anderen Gerät gelöscht und hier seitdem nicht geändert → auch hier löschen
  if (!replace) for (const [id, t] of Object.entries(theirTomb)) { const mine = getItem(id); if (mine && (mine.updatedAt || mine.createdAt || 0) <= t) { await remove(mine); stat.geloescht++; } }
  const idMap = {};
  for (const it of take) for (const b of it.blobs || []) { const x = data.blobs?.[b.id]; if (x && !idMap[b.id]) idMap[b.id] = await S.putBlob(S.unb64(x.data), x.mime); }
  for (const it of take) {
    if (it.blobs) it.blobs = it.blobs.map((b) => ({ ...b, id: idMap[b.id] || b.id }));
    const existing = getItem(it.id);
    if (existing && !replace) for (const b of existing.blobs || []) if (!it.blobs?.some((x) => x.id === b.id)) await S.deleteBlob(b.id);
    const keep = it.updatedAt;
    await save(it);
    if (keep) { it.updatedAt = keep; await S.putItem(it); } // Änderungszeit der Quelle behalten
    existing ? stat.aktualisiert++ : stat.neu++;
  }
  if (replace) await save({ id: 'tombstones', type: 'tombstones', ids: { ...theirTomb } });
  else if (Object.keys(theirTomb).length) { const t = getItem('tombstones') || { id: 'tombstones', type: 'tombstones', ids: {} }; Object.assign(t.ids, theirTomb); await save(t); }
  stat.n = stat.neu + stat.aktualisiert;
  return stat;
}
async function shareSealed(docs) {
  const pw = await askPassword('Verschlüsselt exportieren', 'Lege ein Passwort für diese Datei fest. Gib es dem Empfänger auf einem anderen Weg (z. B. mündlich). Ohne Passwort ist die Datei nicht lesbar.', true);
  if (!pw) return;
  toast('Verschlüssele …');
  const pkg = await S.sealPackage(pw, await collect(docs), 'docs');
  shareOrDownload(new Blob([pkg], { type: 'application/octet-stream' }), `dokument-${today()}.ghx`);
}
async function importSealed(text) {
  const pw = await askPassword('Verschlüsselte Datei öffnen', 'Passwort dieser Datei eingeben.');
  if (!pw) return;
  try {
    const { kind, data } = await S.openPackage(pw, text);
    if (kind === 'backup') {
      const mode = await modal('Sicherung einlesen', h('div', {},
        h('p', {}, `Die Sicherung vom ${new Date(data.exported).toLocaleString('de-DE')} enthält ${data.items.length} Einträge.`),
        h('p', { class: 'small' }, h('b', {}, 'Zusammenführen'), ' (z. B. Handy + Tablet): Von beiden Seiten bleibt alles erhalten. Bei gleichen Einträgen gewinnt der zuletzt geänderte, Doppeltes wird übersprungen, Gelöschtes bleibt gelöscht.'),
        h('p', { class: 'small' }, h('b', {}, 'Ersetzen'), ': Alles auf diesem Gerät wird gelöscht und durch die Sicherung ersetzt (z. B. neues Gerät).')),
      [{ label: 'Ersetzen', cls: 'danger', fn: () => 'replace' }, { label: 'Zusammenführen', fn: () => 'merge' }]);
      if (!mode) return;
      const st = await restore(data, mode === 'replace');
      toast(mode === 'replace' ? `${st.n} Einträge wiederhergestellt.` : `Zusammengeführt: ${st.neu} neu, ${st.aktualisiert} aktualisiert, ${st.behalten} hier neuer, ${st.doppelt} doppelt übersprungen${st.geloescht ? `, ${st.geloescht} gelöscht` : ''}. ${st.n} Einträge wiederhergestellt.`, 7000);
    } else {
      for (const it of data.items) it.id = S.uid();
      const st = await restore(data, false);
      toast(`${st.n} Dokument(e) importiert${st.doppelt ? ` (${st.doppelt} schon vorhanden)` : ''}.`);
    }
    render();
  } catch (e) { toast(e.message, 4000); }
}
// ---- Sicherung auf USB-Stick / Festplatte ----
const LIESMICH = `MEINE GESUNDHEIT – USB-STICK / NOTFALL-PAKET\r\n\r\nDieser Ordner enthält:\r\n- MeineGesundheit-Auto-DATUM.ghb: automatische Sicherung (öffnet sich mit dem App-Passwort, das beim Sichern galt).\r\n- meine-gesundheit-sicherung-DATUM.ghb: von Hand erstellte Sicherung (öffnet sich mit dem dabei gewählten Passwort).\r\n- MeineGesundheit-Scan-....mgb: ausgelagerte große Scans (verschlüsselt, nur mit der App lesbar).\r\n- Notfall-Viewer.html: öffnet eine Sicherung auch OHNE App (am PC doppelklicken, oder auf dem Handy mit Chrome öffnen).\r\n- LIES-MICH.txt: diese Datei.\r\n\r\nNeues Gerät: App installieren, neues Passwort festlegen, dann Mehr -> Sicherung & Austausch -> Datei öffnen -> neueste .ghb wählen -> Passwort eingeben -> Ersetzen.\r\n\r\nAlles hier ist verschlüsselt. Das Passwort steht NICHT auf dem Stick – es liegt auf Papier an zwei getrennten Orten.\r\nWICHTIG: Ein Stick kann kaputtgehen oder verloren gehen. Immer einen zweiten Stick an einem anderen Ort haben.\r\n`;
async function backupBlob(pw) {
  const pkg = await S.sealPackage(pw, await collect(), 'backup');
  const s = settings(); s.lastBackup = Date.now(); await save(s);
  return new Blob([pkg], { type: 'application/octet-stream' });
}
async function viewerBlob() { return new Blob([await (await fetch('notfall.html')).text()], { type: 'text/html' }); }
async function idbHandle(op, val) {
  return new Promise((res) => {
    const r = indexedDB.open('meine-gesundheit-handles', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => { const t = r.result.transaction('h', op === 'get' ? 'readonly' : 'readwrite'); const st = t.objectStore('h'); const q = op === 'get' ? st.get('backupDir') : st.put(val, 'backupDir'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); };
    r.onerror = () => res(null);
  });
}
async function notfallPaket() {
  const pw = await askPassword('Sicherungs-Passwort', 'Mit diesem Passwort wird die Sicherung verschlüsselt (z. B. dein App-Passwort). Es wird nicht auf dem Stick gespeichert.', true);
  if (!pw) return;
  toast('Erstelle Notfall-Paket …');
  const name = `meine-gesundheit-sicherung-${today()}.ghb`;
  const files = [new File([await backupBlob(pw)], name, { type: 'application/octet-stream' }), new File([await viewerBlob()], 'Notfall-Viewer.html', { type: 'text/html' }), new File([LIESMICH], 'LIES-MICH.txt', { type: 'text/plain' })];
  // PC (Chrome/Edge): Ordner auf Stick/Festplatte wählen und merken
  if (window.showDirectoryPicker) {
    try {
      let dir = await idbHandle('get');
      if (dir && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') dir = null;
      if (!dir) { dir = await window.showDirectoryPicker({ id: 'mg-backup', mode: 'readwrite' }); await idbHandle('put', dir); }
      for (const f of files) { const fh = await dir.getFileHandle(f.name, { create: true }); const w = await fh.createWritable(); await w.write(f); await w.close(); }
      toast(`Gespeichert im Ordner „${dir.name}“. Beim nächsten Mal genügt ein Klick.`, 5000);
      render(); return;
    } catch (e) { if (e.name === 'AbortError') return; console.warn(e); }
  }
  // Android: Teilen-Menü → „Dateien“ / „In Dateien speichern“ → USB-Stick wählen
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title: 'Meine Gesundheit – Notfall-Paket' }); render(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) download(f, f.name);
  render();
}
async function forgetBackupDir() { await idbHandle('put', null); toast('Gemerkter Ordner vergessen.'); }

// ---- USB-Stick: automatische Sicherung und ausgelagerte Scans ----
const AUTO_PREFIX = 'MeineGesundheit-Auto-';
async function stickBackup(silent = false) {
  const name = await Stick.name(!silent);
  if (!name) { if (!silent) toast('Stick nicht erreichbar – bitte einstecken bzw. Ordner neu wählen.', 4000); return false; }
  try {
    if (!silent) toast('Sichere auf den Stick …');
    const pkg = await S.sealWithVault(await collect(), 'backup');
    const file = `${AUTO_PREFIX}${today()}.ghb`;
    await Stick.write(file, pkg);
    // Gegenprobe: Datei zurücklesen und vergleichen
    const back = await Stick.read(file);
    if (!back || new TextDecoder().decode(back) !== pkg) throw new Error('Gegenprobe fehlgeschlagen – Sicherung auf dem Stick ist nicht lesbar.');
    await Stick.write('Notfall-Viewer.html', new TextEncoder().encode(await (await viewerBlob()).text()));
    await Stick.write('LIES-MICH.txt', LIESMICH);
    const autos = (await Stick.list()).filter((f) => f.name.startsWith(AUTO_PREFIX)).sort((a, b) => b.name.localeCompare(a.name));
    for (const old of autos.slice(5)) await Stick.remove(old.name); // nur die 5 neuesten behalten
    const st = settings(); st.lastStickBackup = Date.now(); st.lastBackup = Date.now(); await save(st);
    if (!silent) toast(`Auf „${name}“ gesichert und geprüft.`, 4000);
    return true;
  } catch (e) { toast('Stick-Sicherung fehlgeschlagen: ' + e.message, 6000); return false; }
}
async function autoStickBackup() {
  const st = settings();
  if (!st.stickAuto || !(await Stick.configured())) return;
  const last = st.lastStickBackup || 0;
  const changed = items.some((i) => (i.updatedAt || 0) > last && i.id !== 'settings');
  if (!changed && Date.now() - last < 7 * 86400000) return;
  if (await Stick.name(false)) await stickBackup(true) && toast('🔌 Automatisch auf den Stick gesichert.');
}
async function outsourceDialog() {
  if (!(await Stick.name(true))) { toast('Stick nicht erreichbar.'); return; }
  const cand = [];
  for (const d of byType('doc')) for (const b of d.blobs || []) if (!b.onStick) { const raw = await S.getBlobRaw(b.id); if (raw && raw.length > 700000) cand.push({ d, b, size: Math.round(raw.length * 0.75 / 1048576 * 10) / 10, sel: true }); }
  if (!cand.length) { toast('Keine großen Scans (über 0,5 MB) auf dem Gerät.'); return; }
  const ok = await modal('Große Scans auf den Stick auslagern', h('div', {},
    h('p', { class: 'small warn' }, 'Ausgelagerte Scans liegen danach NUR auf dem Stick (verschlüsselt). Ist der Stick kaputt oder weg, sind sie verloren. Deshalb vorher eine zweite Sicherung auf einem anderen Stick machen. Der Text der Dokumente bleibt auf dem Gerät.'),
    cand.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { c.sel = e.target.checked; } }), `${c.d.title} – ${c.b.name || 'Seite'} (${c.size} MB)`))),
  [{ label: 'Auslagern', fn: () => true }]);
  if (!ok) return;
  let n = 0;
  for (const c of cand.filter((x) => x.sel)) {
    const raw = await S.getBlobRaw(c.b.id);
    const file = `MeineGesundheit-Scan-${c.b.id}.mgb`;
    try {
      await Stick.write(file, raw);
      const back = await Stick.read(file);
      if (!back || new TextDecoder().decode(back) !== raw) throw new Error('Gegenprobe fehlgeschlagen');
      c.b.onStick = file; await save(c.d); await S.deleteBlob(c.b.id); n++;
    } catch (e) { toast(`Nicht ausgelagert: ${c.b.name || 'Seite'} (${e.message})`, 5000); }
  }
  toast(`${n} Scan(s) ausgelagert.`, 4000); render();
}
async function bringBackDialog() {
  const list = byType('doc').flatMap((d) => (d.blobs || []).filter((b) => b.onStick).map((b) => ({ d, b })));
  if (!list.length) { toast('Nichts ausgelagert.'); return; }
  if (!(await Stick.name(true))) { toast('Stick nicht erreichbar.'); return; }
  let n = 0;
  for (const { d, b } of list) {
    const raw = await Stick.read(b.onStick);
    if (!raw) continue;
    try { await S.putBlobRaw(b.id, new TextDecoder().decode(raw)); delete b.onStick; await save(d); n++; } catch (e) { console.warn(e); }
  }
  toast(`${n} von ${list.length} Scan(s) zurück auf dem Gerät. Die Dateien bleiben zusätzlich auf dem Stick.`, 5000); render();
}
function stickCard() {
  const st = settings();
  const box = h('div', { class: 'card' }, h('strong', {}, '🔌 USB-Stick / Festplatte'), h('p', { class: 'small muted' }, 'Prüfe Stick …'));
  (async () => {
    const conf = await Stick.configured();
    const name = conf ? await Stick.name(false) : null;
    const onStick = byType('doc').reduce((n, d) => n + (d.blobs || []).filter((b) => b.onStick).length, 0);
    box.replaceChildren(h('strong', {}, '🔌 USB-Stick / Festplatte'),
      !Stick.supported() ? h('p', { class: 'small' }, 'In diesem Browser nicht möglich. In der Android-App oder am PC mit Chrome/Edge geht es.')
        : h('div', {},
          h('p', { class: 'small' }, !conf ? 'Noch kein Stick eingerichtet. Stick (mit OTG-Adapter) einstecken, dann „Stick wählen“ und einen Ordner darauf auswählen.'
            : name ? `✅ Eingerichtet und eingesteckt: „${name}“.` : '⚠️ Eingerichtet, aber gerade nicht erreichbar (nicht eingesteckt?).'),
          st.lastStickBackup ? h('p', { class: 'small muted' }, 'Letzte Stick-Sicherung: ' + new Date(st.lastStickBackup).toLocaleString('de-DE')) : null,
          h('div', { class: 'row wrap' },
            h('button', { class: conf ? '' : 'primary', onclick: async () => { const n = await Stick.choose().catch(() => null); if (n) { const s2 = settings(); s2.stickAuto = true; await save(s2); toast(`Ordner „${n}“ gewählt.`); await stickBackup(false); } render(); } }, conf ? 'Anderen Ordner wählen' : 'Stick wählen'),
            conf ? h('button', { class: 'primary', onclick: async () => { await stickBackup(false); render(); } }, '💾 Jetzt auf Stick sichern') : null),
          conf ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.stickAuto, onchange: async (e) => { const s2 = settings(); s2.stickAuto = e.target.checked; await save(s2); } }), 'Automatisch sichern, wenn der Stick beim Entsperren eingesteckt ist (nur bei Änderungen, die 5 neuesten bleiben)') : null,
          conf ? h('p', { class: 'small muted' }, 'Automatische Sicherungen öffnen sich mit dem App-Passwort. Nach einem Passwortwechsel brauchen ältere Stick-Sicherungen das alte Passwort – deshalb danach gleich neu sichern.') : null,
          conf ? h('div', { class: 'row wrap' },
            h('button', { class: 'small', onclick: outsourceDialog }, '📦 Große Scans auslagern'),
            onStick ? h('button', { class: 'small', onclick: bringBackDialog }, `↩ ${onStick} ausgelagerte zurückholen`) : null,
            h('button', { class: 'small ghost', onclick: async () => { await Stick.forget(); render(); } }, 'Stick vergessen')) : null));
  })();
  return box;
}

function sicherungView() {
  return h('section', {}, back(), h('h2', {}, 'Sicherung & Austausch'),
    h('div', { class: 'note' }, 'Deine Daten liegen nur in dieser App auf diesem Gerät. Wenn das Handy verloren geht oder Browserdaten gelöscht werden, sind sie weg. Exportiere deshalb regelmäßig eine verschlüsselte Sicherung (z. B. auf einen USB-Stick oder in einen Cloud-Ordner – sie ist dort unlesbar ohne Passwort).'),
    h('div', { class: 'card' }, h('strong', {}, 'Komplette Sicherung'),
      h('p', { class: 'small muted' }, 'Alle Dokumente, Bilder, Medikamente, Termine, Wissen. Verschlüsselt mit einem Passwort deiner Wahl (kann dasselbe wie das App-Passwort sein).'),
      h('button', { class: 'primary', onclick: async () => {
        const pw = await askPassword('Sicherungs-Passwort', 'Mit diesem Passwort wird die Sicherungsdatei verschlüsselt. Bitte aufschreiben (Papier, zwei Orte).', true);
        if (!pw) return; toast('Erstelle Sicherung …');
        shareOrDownload(await backupBlob(pw), `meine-gesundheit-sicherung-${today()}.ghb`);
      } }, '💾 Sicherung exportieren'),
      settings().lastBackup ? h('p', { class: 'small muted' }, 'Letzte Sicherung: ' + new Date(settings().lastBackup).toLocaleString('de-DE')) : h('p', { class: 'small warn' }, 'Noch keine Sicherung erstellt.')),
    stickCard(),
    h('div', { class: 'card' }, h('strong', {}, '🧳 Notfall-Paket mit eigenem Passwort'),
      h('p', { class: 'small muted' }, 'Speichert Sicherung, Notfall-Viewer (öffnet die Sicherung auch ohne App) und eine Lies-mich-Datei zusammen.'),
      h('ul', { class: 'small' },
        h('li', {}, 'Handy: USB-Stick (mit OTG-Adapter) einstecken → „Notfall-Paket speichern“ → im Teilen-Menü „Dateien“ bzw. „In Dateien speichern“ → den Stick wählen.'),
        h('li', {}, 'PC (Chrome/Edge): beim ersten Mal den Ordner auf dem Stick/der Festplatte wählen – danach speichert ein Klick dorthin.'),
        h('li', {}, 'Den Stick erkennt die App nicht automatisch beim Einstecken – das erlaubt Android Web-Apps nicht.')),
      h('button', { class: 'primary', onclick: notfallPaket }, '🔌 Notfall-Paket speichern'),
      window.showDirectoryPicker ? h('button', { class: 'small ghost', onclick: forgetBackupDir }, 'Gemerkten Ordner vergessen') : null,
      h('button', { class: 'small', onclick: async () => download(await viewerBlob(), 'Notfall-Viewer.html') }, 'Nur Notfall-Viewer speichern')),
    h('div', { class: 'card' }, h('strong', {}, 'Wiederherstellen / verschlüsselte Datei öffnen'),
      h('p', { class: 'small muted' }, 'Öffnet Sicherungen (.ghb) und verschlüsselt geteilte Dokumente (.ghx).'),
      h('button', { onclick: async () => { const [f] = await pickFile('.ghb,.ghx,application/octet-stream,application/json'); if (f) await importSealed(await f.text()); } }, '📂 Datei öffnen')),
    h('div', { class: 'card' }, h('strong', {}, 'Mehrere Dokumente verschlüsselt teilen'),
      h('p', { class: 'small muted' }, 'Erstellt eine .ghx-Datei, die nur mit Passwort und nur in dieser App geöffnet werden kann.'),
      h('button', { onclick: async () => {
        const docs = byType('doc'); const sel = new Set();
        const ok = await modal('Dokumente auswählen', h('div', { class: 'scroll' }, docs.map((d) => h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => e.target.checked ? sel.add(d.id) : sel.delete(d.id) }), `${d.title} (${de(d.date)})`))), [{ label: 'Weiter', fn: () => sel.size > 0 }]);
        if (ok) shareSealed(docs.filter((d) => sel.has(d.id)));
      } }, '🔐 Auswählen & exportieren')));
}

function einstellungenView() {
  const s = { ...settings() };
  return h('section', {}, back(), h('h2', {}, 'Sicherheit & Einstellungen'),
    h('div', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'Automatisch sperren nach (Minuten ohne Bedienung)'), h('select', { onchange: async (e) => { s.autolock = +e.target.value; await save(s); } }, [1, 2, 5, 10, 15, 30].map((m) => h('option', { value: m, selected: s.autolock === m }, m)))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.lockOnHide, onchange: async (e) => { s.lockOnHide = e.target.checked; await save(s); } }), 'Sperren, wenn die App länger als 1 Minute im Hintergrund war'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!s.keepScans, onchange: async (e) => { s.keepScans = e.target.checked; await save(s); } }), 'Gescannte Fotos behalten (Standard: aus – nach „Geprüft“ bleibt nur der Text, das Papier-Original hast du ja)')),
    unlockCard(),
    securityCard(),
    h('div', { class: 'card' }, h('strong', {}, 'App-Passwort ändern'),
      h('button', { onclick: async () => {
        const old = await askPassword('Aktuelles Passwort', 'Bitte das bisherige Passwort eingeben.'); if (!old) return;
        const nw = await askPassword('Neues Passwort', 'Mindestens 10 Zeichen. Danach den Zettel mit dem Passwort an beiden Orten erneuern! Fingerabdruck und Passwort-QR-Code müssen danach neu eingerichtet werden.', true); if (!nw) return;
        if (nw.length < 10) { toast('Mindestens 10 Zeichen.'); return; }
        const ok = await S.changePassword(old, nw);
        if (ok && bio()?.bioEnrolled()) bio().bioDisable();
        toast(ok ? 'Passwort geändert. Fingerabdruck wurde ausgeschaltet und die alte Passwort-Karte gilt nicht mehr – beides neu einrichten. Danach gleich eine neue Sicherung machen.' : 'Altes Passwort falsch.', ok ? 8000 : 2600);
        render();
      } }, '🔑 Passwort ändern')),
    h('div', { class: 'card' }, h('strong', {}, 'Speicher'), h('p', { class: 'small muted', id: 'quota' }, '…'),
      h('button', { onclick: async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Speicher ist als dauerhaft markiert.' : 'Browser hat dauerhaften Speicher nicht bestätigt – App installieren hilft.'); } }, 'Dauerhaften Speicher anfordern')),
    h('div', { class: 'card danger-zone' }, h('strong', {}, 'Alle Daten löschen'),
      h('p', { class: 'small' }, 'Löscht den Tresor mit allen Dokumenten unwiderruflich von diesem Gerät.'),
      h('button', { class: 'danger', onclick: async () => {
        if (!(await confirmBox('Wirklich alles löschen?', 'Alle Dokumente, Bilder und Einstellungen werden endgültig gelöscht. Ohne Sicherung gibt es keinen Weg zurück.', 'Alles löschen'))) return;
        await S.wipeAll(); location.reload();
      } }, '🗑 Alles löschen')),
    (setTimeout(async () => { const e = await navigator.storage?.estimate?.(); const q = $('#quota'); if (e && q) q.textContent = `Belegt: ${(e.usage / 1048576).toFixed(1)} MB von ca. ${(e.quota / 1048576 / 1024).toFixed(1)} GB verfügbar.`; }, 0), null));
}

// ---------------- Entsperren ohne Tippen: Passwort-QR-Code und Fingerabdruck ----------------
const QR_PREFIX = 'MG-PW1:';
async function qrPng(text) {
  const { default: qrcode } = await import('../lib/qrcode-generator.mjs');
  qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)];
  const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
  const n = q.getModuleCount(), cell = 10, pad = 4 * cell;
  const c = h('canvas', { width: n * cell + 2 * pad, height: n * cell + 2 * pad });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(pad + x * cell, pad + y * cell, cell, cell);
  return c.toDataURL('image/png');
}
const bio = () => (window.MGAndroid && window.MGAndroid.bioAvailable ? window.MGAndroid : null);
function bioCall(method, arg) {
  return new Promise((ok) => { window.MGBio = (res, err) => { window.MGBio = null; ok({ res, err }); }; arg === undefined ? bio()[method]() : bio()[method](arg); });
}
function unlockCard() {
  const box = h('div', { class: 'card' }, h('strong', {}, '🔓 Entsperren ohne langes Tippen'), h('p', { class: 'small muted' }, 'Lädt …'));
  (async () => {
    const sec = await S.getSecurity();
    const b = bio();
    const bioState = b ? b.bioAvailable() : 'none'; // ok | none | no_hardware | not_enrolled
    box.replaceChildren(h('strong', {}, '🔓 Entsperren ohne langes Tippen'),
      h('p', { class: 'small muted' }, 'Das Passwort bleibt immer nötig für: Sicherung einlesen, neues Gerät, nach Passwortwechsel und wenn am Gerät neue Fingerabdrücke angelegt wurden.'),
      h('h4', {}, '👆 Fingerabdruck'),
      !b ? h('p', { class: 'small' }, 'Nur in der Android-App möglich.')
        : bioState === 'old' ? h('p', { class: 'small' }, 'Erst ab Android 11 möglich.') : bioState === 'no_hardware' ? h('p', { class: 'small' }, 'Dieses Gerät hat keinen geeigneten Fingerabdruck-Sensor.')
          : bioState === 'not_enrolled' ? h('p', { class: 'small' }, 'Am Gerät ist noch kein Fingerabdruck eingerichtet (Android-Einstellungen → Sicherheit).')
            : b.bioEnrolled() ? h('div', {}, h('p', { class: 'small' }, '✅ Eingeschaltet.'), h('button', { class: 'small', onclick: async () => { b.bioDisable(); toast('Fingerabdruck ausgeschaltet.'); render(); } }, 'Ausschalten'))
              : h('button', { class: 'primary', onclick: async () => {
                const pw = await askPassword('Fingerabdruck einschalten', 'Bitte das App-Passwort eingeben. Es wird mit einem Schlüssel im Sicherheitschip des Geräts verschlüsselt, der nur nach Fingerabdruck freigegeben wird.');
                if (!pw) return;
                if (!(await S.checkPassword(pw))) { toast('Passwort falsch.'); return; }
                const r = await bioCall('bioEnroll', pw);
                toast(r.res === 'ok' ? 'Fingerabdruck eingeschaltet.' : r.err || 'Abgebrochen.', 5000); render();
              } }, '👆 Fingerabdruck einschalten'),
      h('h4', {}, '🔑 Passwort-QR-Code'),
      h('p', { class: 'small muted' }, 'Ausgedruckte Karte mit QR-Code: Kamera drauf halten, App ist offen. Der Zettel IST der Schlüssel – sicher aufbewahren. Das Passwort steht zusätzlich lesbar darauf (falls die Kamera ausfällt).'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!sec.qrUnlock, onchange: async (e) => { sec.qrUnlock = e.target.checked; await S.setSecurity(sec); } }), 'Knopf „Mit Passwort-QR-Code entsperren“ auf dem Sperrbildschirm zeigen'),
      h('button', { onclick: async () => {
        const pw = await askPassword('Passwort-Karte drucken', 'Bitte das App-Passwort eingeben.');
        if (!pw) return;
        if (!(await S.checkPassword(pw))) { toast('Passwort falsch.'); return; }
        const blob = await passwordQrPDF({ qrPng: await qrPng(QR_PREFIX + pw), password: pw, showPlain: true });
        sec.qrUnlock = true; await S.setSecurity(sec);
        shareOrDownload(blob, 'Passwort-Karte.pdf'); render();
      } }, '🖨 Passwort-Karte (PDF) erstellen'));
  })();
  return box;
}
// Sperrbildschirm: QR-Code mit der Kamera lesen
async function scanPasswordQr(onPassword) {
  const video = h('video', { autoplay: true, playsinline: true, muted: true, class: 'qrvideo' });
  let st, stop = false;
  const close = () => { stop = true; st?.getTracks().forEach((t) => t.stop()); bg.remove(); };
  const bg = h('div', { class: 'modal-bg' }, h('div', { class: 'modal' }, h('h3', {}, 'Passwort-Karte scannen'), video,
    h('p', { class: 'small muted' }, 'QR-Code der Passwort-Karte in die Mitte halten.'),
    h('div', { class: 'row end' }, h('button', { class: 'ghost', onclick: close }, 'Abbrechen'))));
  document.body.append(bg);
  try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); video.srcObject = st; }
  catch (e) { close(); toast('Kamera nicht verfügbar.'); return; }
  const c = document.createElement('canvas');
  while (!stop) {
    await new Promise((r) => setTimeout(r, 350));
    if (!video.videoWidth) continue;
    c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
    const t = await decodeDataMatrix(c).catch(() => null);
    if (t && t.startsWith(QR_PREFIX)) { close(); onPassword(t.slice(QR_PREFIX.length)); return; }
  }
}

function securityCard() {
  const box = h('div', { class: 'card' }, h('strong', {}, 'Schutz bei falscher Passworteingabe'), h('p', { class: 'small muted' }, 'Lädt …'));
  (async () => {
    const sec = await S.getSecurity();
    const set = async (k, v) => { sec[k] = v; await S.setSecurity(sec); };
    const perm = await navigator.permissions?.query({ name: 'camera' }).catch(() => null);
    box.innerHTML = '';
    box.append(h('strong', {}, 'Schutz bei falscher Passworteingabe'),
      h('p', { class: 'small muted' }, 'Ab dem 3. Fehlversuch wächst die Wartezeit (15 s, 30 s, 1 min … bis 15 min).'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sec.intruderPhoto, onchange: (e) => set('intruderPhoto', e.target.checked) }), 'Ab dem 2. Fehlversuch heimlich ein Foto mit der Frontkamera machen. Es wird sofort verschlüsselt und erst nach dem Entsperren angezeigt.'),
      perm && perm.state !== 'granted' ? h('div', { class: 'small warn' }, 'Kamera ist noch nicht erlaubt – ohne Erlaubnis kann kein Foto gemacht werden. ',
        h('button', { class: 'small', onclick: async () => { try { const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }); st.getTracks().forEach((t) => t.stop()); toast('Kamera erlaubt.'); render(); } catch (e) { toast('Kamera wurde nicht erlaubt.'); } } }, 'Kamera erlauben')) : null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sec.alarm, onchange: (e) => set('alarm', e.target.checked) }), 'Ab dem 3. Fehlversuch lauten Alarmton abspielen und vibrieren'),
      h('button', { class: 'small', onclick: () => playAlarm(2) }, '🔊 Alarm testen'),
      h('label', { class: 'field' }, h('span', {}, 'Selbstlöschung nach Fehlversuchen'), h('select', { onchange: async (e) => {
        const v = +e.target.value;
        if (v && !(await confirmBox('Selbstlöschung einschalten?', `Nach ${v} falschen Eingaben werden ALLE Daten auf diesem Gerät endgültig gelöscht – auch wenn du dich selbst vertippst oder jemand absichtlich falsche Passwörter eingibt. Nur mit aktueller Sicherung einschalten!`, 'Einschalten'))) { e.target.value = String(sec.wipeAfter); return; }
        await set('wipeAfter', v);
      } }, [[0, 'Aus (empfohlen)'], [20, 'nach 20 Fehlversuchen'], [30, 'nach 30 Fehlversuchen']].map(([v, l]) => h('option', { value: v, selected: sec.wipeAfter === v }, l)))));
  })();
  return box;
}

function infoView() {
  const li = (t) => h('li', {}, t);
  return h('section', {}, back(), h('h2', {}, 'Datenschutz & Hilfe'),
    h('div', { class: 'card' }, h('strong', {}, 'So sind deine Daten geschützt'), h('ul', {},
      li('Die App arbeitet komplett offline. Sie sendet nichts ins Internet – es gibt keine Server, keine Cloud, kein Tracking.'),
      li('Alles wird mit AES-256-GCM verschlüsselt. Der Schlüssel wird aus deinem Passwort abgeleitet (PBKDF2, 600.000 Runden) und existiert nur im Arbeitsspeicher, solange die App entsperrt ist.'),
      li('Fotos aus dem Scanner werden direkt in der App aufgenommen und verschlüsselt gespeichert. Sie landen nicht in der Galerie oder Fotos-App.'),
      li('Nach Inaktivität oder im Hintergrund sperrt sich die App automatisch.'),
      li('Anonymisieren ersetzt persönliche Angaben durch Platzhalter. Prüfe den Text trotzdem immer selbst, bevor du ihn irgendwo einfügst.'))),
    h('div', { class: 'card' }, h('strong', {}, 'Wichtig'), h('ul', {},
      li('Passwort vergessen = Daten verloren. Bewahre es auf Papier an zwei getrennten Orten auf (z. B. zu Hause und bei einer Vertrauensperson).'),
      li('Erstelle regelmäßig eine verschlüsselte Sicherung (Mehr → Sicherung).'),
      li('Importierte Dateien (z. B. aus der ePA-App oder Downloads) liegen danach noch im Download-Ordner – dort selbst löschen.'),
      li('Kalender-Einträge liegen in deinem Kalender und damit evtl. in der Cloud. Daher standardmäßig neutrale Titel.'),
      li('Die Erklärungen sind Hilfen zum Verständnis, keine Diagnose. Laborwerte immer mit dem Normbereich deines Labors vergleichen.'))),
    h('div', { class: 'card' }, h('strong', {}, 'Wissens-Update-Paket (Format)'),
      h('pre', { class: 'code' }, '{\n  "app": "meine-gesundheit",\n  "kind": "kb-pack",\n  "name": "Mein Paket",\n  "version": "2027-01",\n  "entries": [\n    { "kind": "term", "t": "Begriff", "a": ["Variante"], "e": "Erklärung" },\n    { "kind": "abbr", "t": "Abk.", "e": "Bedeutung" },\n    { "kind": "med", "t": "Wirkstoff", "a": ["Handelsname"], "f": "Wofür", "e": "Beachten", "g": ["nsar"] },\n    { "kind": "note", "t": "Stichwort", "e": "Hinweis" }\n  ]\n}')),
    h('p', { class: 'small muted' }, 'Version ' + KB_VERSION));
}

// ---------------- Über diese App ----------------
function aboutPublic() {
  return h('div', {},
    h('p', {}, '„Meine Gesundheit“ ist eine private, kostenlose App ohne Internetverbindung. Sie wurde für die Familie gebaut und wird von dieser Person betreut:'),
    ABOUT.name || ABOUT.email ? h('p', {}, h('strong', {}, ABOUT.name || ''), ABOUT.email ? h('div', {}, h('a', { href: 'mailto:' + ABOUT.email }, ABOUT.email)) : null)
      : h('p', { class: 'small muted' }, '(Name und E-Mail sind noch nicht eingetragen.)'),
    h('p', { class: 'small muted' }, 'Bitte bei Fragen, Fehlern oder einer vermuteten Sicherheitslücke dort melden. Gesundheitsdaten nie per E-Mail schicken.'));
}
function aboutView() {
  const st = settings();
  const x = { addr: st.aboutAddress || '', phone: st.aboutPhone || '' };
  return h('section', {}, back(), h('h2', {}, '🍀 Über diese App'),
    h('div', { class: 'card' }, aboutPublic()),
    h('div', { class: 'card' }, h('strong', {}, 'Anschrift und Telefon des Ansprechpartners'),
      h('p', { class: 'small muted' }, 'Nur hier im geschützten Bereich sichtbar und verschlüsselt gespeichert.'),
      h('label', { class: 'field' }, h('span', {}, 'Anschrift'), h('textarea', { rows: 3, oninput: (e) => { x.addr = e.target.value; } }, x.addr)),
      h('label', { class: 'field' }, h('span', {}, 'Telefon'), h('input', { type: 'tel', value: x.phone, oninput: (e) => { x.phone = e.target.value; } })),
      h('button', { class: 'primary', onclick: async () => { const s2 = settings(); s2.aboutAddress = x.addr.trim(); s2.aboutPhone = x.phone.trim(); await save(s2); toast('Gespeichert.'); } }, 'Speichern')),
    h('p', { class: 'small muted' }, 'Version ' + KB_VERSION));
}

const VIEWS = { about: aboutView, notizblock: notizblockView, labor: laborView, kontakte: kontakteView, epa: epaView, docs: docsView, doc: docView, laufzettel: laufzettelView, termine: termineView, mehr: mehrView, profil: profilView, meds: medsView, tagebuch: tagebuchView, wissen: wissenView, recherche: rechercheView, sicherung: sicherungView, einstellungen: einstellungenView, info: infoView };

// ---------------- Start ----------------
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
addEventListener('pagehide', () => { stopCamera(); stopOcr(); });
lockScreen();
