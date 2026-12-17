// PFLICHT bei jedem Update: Sicherungen älterer Versionen müssen sich vollständig einlesen lassen.
// sicherung_v1.0_alle-arten.ghb wurde mit der echten Version 1.0 erzeugt (werkzeuge/sicherung-v1-erzeugen.mjs).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { WEB, TESTDATEN } from '../unit/_pfad.mjs';
import { starteServer } from '../../werkzeuge/server.mjs';
const { chromium } = await import('playwright');
const PW = 'Pruef-Testpasswort-2026';
let browser, srv;
before(async () => { srv = await starteServer(WEB); browser = await chromium.launch(); });
after(async () => { await browser?.close(); srv?.server.close(); });

async function neueApp() {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(String(e)));
  await page.goto(srv.url);
  await page.fill('#pw', PW); await page.fill('input[name=password2]', PW); await page.click('button[type=submit]');
  await page.waitForSelector('nav', { timeout: 30000 });
  return { ctx, page, fehler };
}
async function einlesen(page, datei) {
  await page.click('nav button:has-text("Mehr")');
  await page.click('text=Sicherung & Austausch');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button:has-text("📂 Datei öffnen")')]);
  await fc.setFiles(path.join(TESTDATEN, datei));
  await page.fill('.modal input[type=password]', PW);
  await page.click('.modal button:has-text("OK")');
}

for (const [datei, erwartet] of [['sicherung_v1.0_alle-arten.ghb', 11], ['sicherung_erfunden.ghb', 2]]) {
  test(`Alte Sicherung ${datei} wird vollständig eingelesen`, async () => {
    const { ctx, page, fehler } = await neueApp();
    await einlesen(page, datei);
    // Rückfrage „ersetzen oder zusammenführen“ – egal welche, beides muss alles übernehmen
    const knopf = page.locator('.modal button.primary, .modal button.danger').last();
    await knopf.click();
    await page.waitForSelector('text=/Einträge wiederhergestellt/', { timeout: 60000 });
    const r = await page.evaluate(async () => {
      const S = await import('/js/store.js');
      const all = await S.allItems();
      const doc = all.find((i) => i.id === 'v1doc01');
      let blobOk = null;
      if (doc) { const b = await S.getBlob(doc.blobs[0].id); blobOk = !!(b && b.bytes.length > 1000); }
      return { n: all.filter((i) => !['settings'].includes(i.id) || true).length, ids: all.map((i) => i.id), blobOk };
    });
    for (const id of datei.includes('v1.0') ? ['profile', 'v1doc01', 'v1doc02', 'v1med01', 'v1med02', 'v1con01', 'v1rem01', 'v1vac01', 'v1dia01', 'v1kb001'] : ['test0001', 'test0002'])
      assert.ok(r.ids.includes(id), `Eintrag ${id} fehlt nach dem Einlesen`);
    if (datei.includes('v1.0')) assert.equal(r.blobOk, true, 'Bild aus der Sicherung fehlt');
    assert.ok(r.n >= erwartet);
    assert.deepEqual(fehler, []);
    await ctx.close();
  });
}
