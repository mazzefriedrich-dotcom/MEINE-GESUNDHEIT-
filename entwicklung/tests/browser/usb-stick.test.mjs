// USB-Stick: Ordner wählen, automatische Sicherung (v2, App-Passwort), Scans auslagern und zurückholen.
// Der Stick wird hier durch eine nachgebildete Android-Schnittstelle im Arbeitsspeicher ersetzt.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { umgebung, neueApp, sicherungLaden, mehr, PW } from './_app.mjs';
let U;
before(async () => { U = await umgebung(); });
after(async () => { await U.ende(); });
const FAKE = () => {
  const files = {}; const buf = {};
  window.__stick = files;
  window.MGAndroid = {
    isApp: () => false,
    begin: (id) => { buf[id] = ''; }, append: (id, b) => { buf[id] += atob(b); },
    stickChoose: () => { localStorage.setItem('fakeStick', '1'); setTimeout(() => window.MGStickChosen('STICK'), 10); },
    stickConfigured: () => !!localStorage.getItem('fakeStick'), stickName: () => (localStorage.getItem('fakeStick') ? 'STICK' : null), stickForget: () => localStorage.removeItem('fakeStick'),
    stickWrite: (id, name) => { files[name] = btoa(buf[id]); delete buf[id]; return true; },
    stickRead: (name) => files[name] ?? null,
    stickList: () => JSON.stringify(Object.keys(files).map((n) => ({ name: n, size: files[n].length, modified: 0 }))),
    stickDelete: (name) => { delete files[name]; return true; },
  };
};

test('Stick wählen sichert sofort; Sicherung öffnet sich mit dem App-Passwort; Scans auslagern und zurückholen', { timeout: 120000 }, async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await page.addInitScript(FAKE); await page.reload();
  await page.fill('#pw', PW); await page.click('button[type=submit]'); await page.waitForSelector('nav');
  await sicherungLaden(page);
  // großen Scan anlegen (1,2 MB)
  await page.evaluate(async () => {
    const S = await import('/js/store.js');
    const big = new Uint8Array(1200000); for (let i = 0; i < big.length; i += 65536) crypto.getRandomValues(big.subarray(i, i + 65536));
    const all = await S.allItems(); const d = all.find((i) => i.id === 'v1doc02');
    d.blobs = [{ id: await S.putBlob(big, 'application/octet-stream'), mime: 'application/octet-stream', name: 'gross.bin' }]; d.updatedAt = Date.now(); await S.putItem(d);
  });
  await page.reload(); await page.fill('#pw', PW); await page.click('button[type=submit]'); await page.waitForSelector('nav');
  await mehr(page, 'Sicherung & Austausch');
  await page.click('button:has-text("Stick wählen")');
  await page.waitForSelector('text=/gesichert und geprüft/', { timeout: 60000 });
  const namen = await page.evaluate(() => Object.keys(window.__stick));
  assert.ok(namen.some((n) => /^MeineGesundheit-Auto-\d{4}-\d\d-\d\d\.ghb$/.test(n)));
  assert.ok(namen.includes('Notfall-Viewer.html') && namen.includes('LIES-MICH.txt'));
  const ghb = await page.evaluate(() => { const n = Object.keys(window.__stick).find((x) => x.endsWith('.ghb')); return atob(window.__stick[n]); });
  assert.ok(!ghb.includes('ERFUNDEN'), 'Sicherung muss verschlüsselt sein');
  // Auslagern
  await page.click('button:has-text("Große Scans auslagern")');
  await page.click('.modal button:has-text("Auslagern")');
  await page.waitForSelector('text=/ausgelagert/');
  const r = await page.evaluate(async () => { const S = await import('/js/store.js'); const d = (await S.allItems()).find((i) => i.id === 'v1doc02'); return { ref: d.blobs[0].onStick, lokal: !!(await S.getBlob(d.blobs[0].id)) }; });
  assert.match(r.ref, /^MeineGesundheit-Scan-.*\.mgb$/);
  assert.equal(r.lokal, false);
  // Zurückholen
  await page.click('button:has-text("ausgelagerte zurückholen")');
  await page.waitForSelector('text=/zurück auf dem Gerät/');
  const zur = await page.evaluate(async () => { const S = await import('/js/store.js'); const d = (await S.allItems()).find((i) => i.id === 'v1doc02'); return { ref: d.blobs[0].onStick || null, len: (await S.getBlob(d.blobs[0].id)).bytes.length }; });
  assert.deepEqual(zur, { ref: null, len: 1200000 });
  // Auto-Sicherung auf frischem Gerät mit dem App-Passwort öffnen
  const dir = mkdtempSync(path.join(tmpdir(), 'mg-'));
  const datei = path.join(dir, 'auto.ghb'); writeFileSync(datei, ghb);
  const B = await neueApp(U);
  await mehr(B.page, 'Sicherung & Austausch');
  const [fc] = await Promise.all([B.page.waitForEvent('filechooser'), B.page.click('button:has-text("📂 Datei öffnen")')]);
  await fc.setFiles(datei);
  await B.page.fill('.modal input[type=password]', PW);
  await B.page.click('.modal button:has-text("OK")');
  await B.page.click('.modal button:has-text("Ersetzen")');
  await B.page.waitForSelector('text=/Einträge wiederhergestellt/', { timeout: 60000 });
  const n = await B.page.evaluate(async () => (await (await import('/js/store.js')).allItems()).filter((i) => i.type === 'doc').length);
  assert.equal(n, 2);
  // Notfall-Viewer öffnet die automatische Sicherung ebenfalls
  await B.page.goto(U.srv.url + 'notfall.html');
  await B.page.setInputFiles('#file', datei);
  await B.page.fill('#pw', PW); await B.page.click('#open');
  await B.page.waitForSelector('text=Praxis Dr. Beispiel', { timeout: 30000 });
  assert.deepEqual([...fehler, ...B.fehler], []);
  await ctx.close(); await B.ctx.close();
});
