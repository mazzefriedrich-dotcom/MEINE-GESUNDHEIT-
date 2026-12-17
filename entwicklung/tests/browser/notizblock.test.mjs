// Notizblock: schreiben, als Dokument ablegen, Zettel fotografieren (Foto wird nicht gespeichert)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { umgebung, neueApp, mehr } from './_app.mjs';
let U;
before(async () => { U = await umgebung({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); });
after(async () => { await U.ende(); });
const alle = (page) => page.evaluate(async () => (await (await import('/js/store.js')).allItems()));

test('Notiz schreiben, als Dokument ablegen; Zettel-Foto wird zu Text ohne gespeichertes Bild', { timeout: 180000 }, async () => {
  const { ctx, page, fehler } = await neueApp(U, { permissions: ['camera'] });
  await mehr(page, 'Notizblock');
  assert.match(await page.textContent('main'), /Android-App/); // Diktat nur in der App
  await page.click('button:has-text("Neue Notiz")');
  await page.fill('textarea.big', 'Hausarzt fragen: Blutdruck morgens');
  await page.waitForTimeout(900);
  assert.ok((await alle(page)).some((i) => i.type === 'memo' && /Blutdruck/.test(i.text)));
  await page.click('button:has-text("Als Dokument ablegen")');
  await page.waitForSelector('.docnav');
  const it = await alle(page);
  assert.ok(it.some((i) => i.type === 'doc' && i.category === 'Notiz' && /Blutdruck/.test(i.text)));
  assert.equal(it.filter((i) => i.type === 'memo').length, 0);
  await mehr(page, 'Notizblock');
  await page.click('button:has-text("Zettel fotografieren")');
  await page.waitForFunction(() => document.querySelector('.scanner video')?.videoWidth > 0, null, { timeout: 30000 });
  await page.click('.shutter');
  await page.click('.scan-bar button:has-text("Fertig")');
  await page.waitForSelector('h2:has-text("Notizblock")', { timeout: 60000 }).catch(async (e) => { await page.screenshot({ path: '/tmp/nb-fail.png' }); console.log('STATUS', await page.textContent('body')); throw e; });
  const it2 = await alle(page);
  assert.equal(it2.filter((i) => i.type === 'memo').length, 1);
  const blobs = await page.evaluate(async () => (await (await import('/js/store.js')).allBlobIds()).length);
  assert.equal(blobs, 0, 'Das Zettel-Foto darf nicht gespeichert werden');
  assert.deepEqual(fehler, []);
  await ctx.close();
});
