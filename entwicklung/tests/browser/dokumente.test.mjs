// Dokumente durchblättern: Vorschau-Liste, Markieren, Mehrfachauswahl, Blättern, Text-Auswahl-Menü
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { umgebung, neueApp, sicherungLaden } from './_app.mjs';
let U;
before(async () => { U = await umgebung(); });
after(async () => { await U.ende(); });
const alle = (page) => page.evaluate(async () => (await (await import('/js/store.js')).allItems()));

test('Liste zeigt Vorschau, Stern markiert, Blättern und Wischen wechseln das Dokument', async () => {
  const { ctx, page, fehler } = await neueApp(U, { hasTouch: true, viewport: { width: 800, height: 1100 } });
  await sicherungLaden(page);
  await page.click('nav button:has-text("Dokumente")');
  await page.waitForSelector('.drow');
  assert.equal(await page.locator('.drow').count(), 2);
  assert.match(await page.locator('.drow').first().textContent(), /Kalium 5,6/);
  await page.locator('.drow .star').first().click();
  assert.equal((await alle(page)).find((i) => i.id === 'v1doc01').starred, true);
  await page.click('button:has-text("Nur wichtige")');
  assert.equal(await page.locator('.drow').count(), 1);
  await page.click('button:has-text("Nur wichtige")');
  await page.locator('.drow').first().click();
  await page.waitForSelector('.docnav');
  assert.match(await page.textContent('.docnav'), /1 \/ 2/);
  await page.click('button[aria-label="Nächstes Dokument"]');
  assert.match(await page.textContent('.docnav'), /2 \/ 2/);
  // nach rechts wischen = vorheriges Dokument
  await page.evaluate(() => {
    const el = document.querySelector('main section');
    const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(100)], changedTouches: [t(100)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(400)], bubbles: true }));
  });
  assert.match(await page.textContent('.docnav'), /1 \/ 2/);
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Markierten Text als Kontakt anlegen und in den Notizblock legen', async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await page.evaluate(async () => {
    const S = await import('/js/store.js');
    await S.putItem({ id: 'd1', type: 'doc', title: 'Brief', date: '2026-11-03', category: 'Arztbrief', doctor: '', text: 'Kopfzeile\nPraxis Dr. Sonne\nInnere Medizin\nMusterweg 5\n12345 Musterstadt\nTel. 0301 234567\nFax: 0301 234568\nBefund folgt', notes: [], blobs: [], createdAt: 1 });
  });
  await page.reload(); await page.fill('#pw', 'Pruef-Testpasswort-2026'); await page.click('button[type=submit]'); await page.waitForSelector('nav');
  await page.locator('.drow').first().click();
  await page.click('.tabs button:has-text("Text")');
  await page.evaluate(() => { const ta = document.querySelector('textarea.big'); const s = ta.value.indexOf('Praxis'); const e = ta.value.indexOf('Befund'); ta.focus(); ta.setSelectionRange(s, e); ta.dispatchEvent(new Event('select')); });
  await page.waitForSelector('.selmenu button');
  await page.click('.selmenu button:has-text("Als Kontakt")');
  const werte = await page.$$eval('.modal input', (xs) => xs.map((x) => x.value));
  assert.ok(werte.includes('Praxis Dr. Sonne'));
  assert.ok(werte.includes('Innere Medizin'));
  assert.ok(werte.some((v) => v.includes('0301 234567')));
  assert.ok(werte.some((v) => v.includes('0301 234568')));
  assert.ok(werte.some((v) => v.includes('Musterweg 5') && v.includes('12345 Musterstadt')));
  await page.click('.modal button:has-text("Speichern")');
  await page.waitForFunction(() => !document.querySelector('.modal-bg'));
  await page.waitForTimeout(300);
  await page.evaluate(() => { const ta = document.querySelector('textarea.big'); ta.focus(); ta.setSelectionRange(0, 9); ta.dispatchEvent(new Event('select')); });
  await page.click('.selmenu button:has-text("In Notizblock")');
  await page.waitForTimeout(300);
  const items = await alle(page);
  assert.ok(items.some((i) => i.type === 'contact' && i.name === 'Praxis Dr. Sonne'));
  assert.ok(items.some((i) => i.type === 'memo' && i.text === 'Kopfzeile'));
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Mehrere Dokumente auswählen und löschen', async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await sicherungLaden(page);
  await page.click('nav button:has-text("Dokumente")');
  await page.click('button:has-text("Mehrere auswählen")');
  await page.locator('.drow').nth(0).click();
  await page.locator('.drow').nth(1).click();
  assert.match(await page.textContent('.bulkbar'), /2 markiert/);
  await page.click('.bulkbar button:has-text("Löschen")');
  await page.click('.modal button:has-text("Löschen")');
  await page.waitForSelector('.empty');
  assert.equal((await alle(page)).filter((i) => i.type === 'doc').length, 0);
  assert.deepEqual(fehler, []);
  await ctx.close();
});
