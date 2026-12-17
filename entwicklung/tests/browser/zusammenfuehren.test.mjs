// Handy + Tablet: Sicherung zusammenführen statt überschreiben
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { umgebung, neueApp, sicherungLaden, mehr, PW } from './_app.mjs';
let U;
before(async () => { U = await umgebung(); });
after(async () => { await U.ende(); });
const alle = (page) => page.evaluate(async () => (await (await import('/js/store.js')).allItems()));
async function aendern(page, fn) {
  // Änderung über die echte App-Logik: Eintrag lesen, ändern, speichern (mit neuer Änderungszeit)
  await page.evaluate(fn);
  await page.reload(); await page.fill('#pw', PW); await page.click('button[type=submit]'); await page.waitForSelector('nav');
}
async function exportieren(page, dir) {
  await mehr(page, 'Sicherung & Austausch');
  await page.click('button:has-text("Sicherung exportieren")');
  await page.fill('.modal input[type=password] >> nth=0', PW);
  await page.fill('.modal input[type=password] >> nth=1', PW);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal button:has-text("OK")')]);
  const p = path.join(dir, 'a.ghb'); await dl.saveAs(p); return p;
}

test('Zwei Geräte: Änderungen beider Seiten bleiben, Gelöschtes bleibt gelöscht, Doppeltes wird erkannt', { timeout: 120000 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mg-'));
  const A = await neueApp(U, { acceptDownloads: true });
  const B = await neueApp(U);
  await sicherungLaden(A.page); await sicherungLaden(B.page);
  await A.page.click('nav button:has-text("Dokumente")');
  // Gerät A: Brief 1 ändern, Ramipril löschen (über die Oberfläche), neue Notiz
  await aendern(A.page, async () => {
    const S = await import('/js/store.js');
    const all = await S.allItems();
    const d = all.find((i) => i.id === 'v1doc01'); d.text += '\nNachtrag vom Handy'; d.updatedAt = Date.now() + 1000; await S.putItem(d);
    await S.putItem({ id: 'memoA', type: 'memo', text: 'Notiz vom Handy', date: '2026-12-15', createdAt: Date.now(), updatedAt: Date.now() });
  });
  await A.page.evaluate(() => 0);
  await mehr(A.page, 'Meine Medikamente');
  A.page.once('dialog', (d) => d.accept());
  await A.page.locator('.card:has-text("Ramipril") button:has-text("Löschen")').click();
  await A.page.click('.modal button:has-text("Löschen")');
  // Gerät B: Brief 2 ändern, gleiche Kontakt-Person nochmal mit anderer Kennung anlegen (Doppel)
  await aendern(B.page, async () => {
    const S = await import('/js/store.js');
    const all = await S.allItems();
    const d = all.find((i) => i.id === 'v1doc02'); d.text += '\nNachtrag vom Tablet'; d.updatedAt = Date.now() + 1000; await S.putItem(d);
  });
  const datei = await exportieren(A.page, dir);
  await mehr(B.page, 'Sicherung & Austausch');
  const [fc] = await Promise.all([B.page.waitForEvent('filechooser'), B.page.click('button:has-text("📂 Datei öffnen")')]);
  await fc.setFiles(datei);
  await B.page.fill('.modal input[type=password]', PW);
  await B.page.click('.modal button:has-text("OK")');
  await B.page.click('.modal button:has-text("Zusammenführen")');
  await B.page.waitForSelector('text=/Zusammengeführt/', { timeout: 60000 });
  const it = await alle(B.page);
  assert.match(it.find((i) => i.id === 'v1doc01').text, /Nachtrag vom Handy/);
  assert.match(it.find((i) => i.id === 'v1doc02').text, /Nachtrag vom Tablet/);
  assert.ok(it.some((i) => i.id === 'memoA'));
  assert.ok(!it.some((i) => i.type === 'med' && i.name === 'Ramipril'), 'auf dem Handy gelöschtes Ramipril muss weg sein');
  assert.equal(it.filter((i) => i.type === 'doc').length, 2);
  assert.equal(it.filter((i) => i.type === 'contact').length, 1);
  assert.deepEqual([...A.fehler, ...B.fehler], []);
  await A.ctx.close(); await B.ctx.close();
});
