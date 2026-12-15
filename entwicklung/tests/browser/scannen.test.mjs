// Scannen mit (simulierter) Kamera: Auslöse-Bestätigung, Lesen im Hintergrund, Dokument entsteht
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WEB } from '../unit/_pfad.mjs';
import { starteServer } from '../../werkzeuge/server.mjs';
const { chromium } = await import('playwright');
const PW = 'Pruef-Testpasswort-2026';
let browser, srv;
before(async () => { srv = await starteServer(WEB); browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); });
after(async () => { await browser?.close(); srv?.server.close(); });

test('Zwei Seiten aufnehmen: Herz erscheint, Text wird im Hintergrund gelesen, Dokument wird angelegt', { timeout: 180000 }, async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', permissions: ['camera'] });
  const page = await ctx.newPage();
  const fehler = []; page.on('pageerror', (e) => fehler.push(String(e)));
  await page.goto(srv.url);
  await page.fill('#pw', PW); await page.fill('input[name=password2]', PW); await page.click('button[type=submit]');
  await page.waitForSelector('nav');
  await page.click('nav button:has-text("Scannen")');
  await page.waitForFunction(() => document.querySelector('.scanner video')?.videoWidth > 0, null, { timeout: 30000 });
  await page.click('.shutter');
  await page.waitForSelector('.scan-stage.shot');
  await page.click('.shutter');
  await page.waitForFunction(() => document.querySelectorAll('.thumb').length === 2);
  await page.waitForFunction(() => /2 fertig|Text gelesen/.test(document.querySelector('.scan-status').textContent), null, { timeout: 120000 });
  await page.click('.scan-bar button:has-text("Fertig")');
  let n = 0;
  for (let i = 0; i < 240 && !n; i++) {
    n = await page.evaluate(async () => (await (await import('/js/store.js')).allItems()).filter((i) => i.type === 'doc' && i.blobs.length === 2 && i.needsReview).length);
    if (!n) await page.waitForTimeout(500);
  }
  assert.equal(n, 1);
  assert.deepEqual(fehler, []);
  await ctx.close();
});
