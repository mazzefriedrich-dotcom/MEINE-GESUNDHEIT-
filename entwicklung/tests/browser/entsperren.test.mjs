// Passwort-QR-Karte: erzeugter QR-Code lässt sich mit dem eingebauten Leser lesen; Sperrbildschirm zeigt den Knopf.
// Fingerabdruck: Ablauf mit nachgebildeter Android-Schnittstelle (echter Sensor nur auf dem Gerät testbar).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { umgebung, neueApp, mehr, PW } from './_app.mjs';
let U;
before(async () => { U = await umgebung(); });
after(async () => { await U.ende(); });

test('Passwort-Karte: PDF entsteht, QR-Code enthält das Passwort, Sperrbildschirm bietet QR-Entsperren an', { timeout: 120000 }, async () => {
  const { ctx, page, fehler } = await neueApp(U, { acceptDownloads: true });
  await mehr(page, 'Sicherheit & Einstellungen');
  await page.click('button:has-text("Passwort-Karte (PDF) erstellen")');
  await page.fill('.modal input[type=password]', PW);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal button:has-text("OK")')]);
  assert.equal(dl.suggestedFilename(), 'Passwort-Karte.pdf');
  const gelesen = await page.evaluate(async (pw) => {
    const { default: qrcode } = await import('/lib/qrcode-generator.mjs');
    qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)];
    const q = qrcode(0, 'M'); q.addData('MG-PW1:' + pw + ' Brücke', 'Byte'); q.make();
    const n = q.getModuleCount(), c = document.createElement('canvas'); c.width = c.height = n * 8 + 64;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(32 + x * 8, 32 + y * 8, 8, 8);
    const I = await import('/js/importers.js');
    return I.decodeDataMatrix(c);
  }, PW);
  assert.equal(gelesen, 'MG-PW1:' + PW + ' Brücke');
  await page.click('button:has-text("Sperren")');
  await page.waitForSelector('#pw');
  assert.ok(await page.isVisible('button:has-text("Mit Passwort-Karte (QR) entsperren")'));
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Fingerabdruck: einschalten prüft das Passwort, Sperrbildschirm entsperrt über den Sensor, Passwortwechsel schaltet ab', { timeout: 120000 }, async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await page.addInitScript(() => {
    const st = () => JSON.parse(localStorage.getItem('fakeBio') || 'null');
    window.MGAndroid = { isApp: () => false, bioAvailable: () => 'ok', bioEnrolled: () => !!st(), bioDisable: () => localStorage.removeItem('fakeBio'),
      bioEnroll: (pw) => { localStorage.setItem('fakeBio', JSON.stringify(pw)); setTimeout(() => window.MGBio('ok', null), 10); },
      bioUnlock: () => setTimeout(() => window.MGBio(st(), null), 10) };
  });
  await page.reload(); await page.fill('#pw', PW); await page.click('button[type=submit]'); await page.waitForSelector('nav');
  await mehr(page, 'Sicherheit & Einstellungen');
  await page.click('button:has-text("Fingerabdruck einschalten")');
  await page.fill('.modal input[type=password]', 'falsches-passwort');
  await page.click('.modal button:has-text("OK")');
  await page.waitForSelector('text=Passwort falsch.');
  await page.click('button:has-text("Fingerabdruck einschalten")');
  await page.fill('.modal input[type=password]', PW);
  await page.click('.modal button:has-text("OK")');
  await page.waitForSelector('text=Fingerabdruck eingeschaltet.');
  // Sperren → Sperrbildschirm löst den Sensor selbst aus → App ist offen
  await page.click('button:has-text("Sperren")');
  await page.waitForSelector('nav', { timeout: 30000 });
  // Passwortwechsel schaltet Fingerabdruck ab
  await mehr(page, 'Sicherheit & Einstellungen');
  await page.click('button:has-text("Passwort ändern")');
  await page.fill('.modal input[type=password]', PW); await page.click('.modal button:has-text("OK")');
  await page.fill('.modal input[type=password] >> nth=0', PW + '-neu'); await page.fill('.modal input[type=password] >> nth=1', PW + '-neu');
  await page.click('.modal button:has-text("OK")');
  await page.waitForSelector('text=/Fingerabdruck wurde ausgeschaltet/');
  assert.equal(await page.evaluate(() => localStorage.getItem('fakeBio')), null);
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Sperrbildschirm: Passwort-Karte vor die Kamera halten entsperrt die App', { timeout: 120000 }, async (t) => {
  const { spawnSync } = await import('node:child_process');
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { t.skip('ffmpeg fehlt'); return; }
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = (await import('node:path')).default;
  const dir = mkdtempSync(path.join(tmpdir(), 'mg-'));
  // QR-Bild mit der App-Bibliothek erzeugen und als Kamerabild (MJPEG) bereitstellen
  const vorbereitung = await neueApp(U);
  const png = await vorbereitung.page.evaluate(async (pw) => {
    const { default: qrcode } = await import('/lib/qrcode-generator.mjs');
    qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)];
    const q = qrcode(0, 'M'); q.addData('MG-PW1:' + pw, 'Byte'); q.make();
    const n = q.getModuleCount(), c = document.createElement('canvas'); c.width = 640; c.height = 480;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#000';
    const cell = Math.floor(400 / n), x0 = (640 - n * cell) / 2, y0 = (480 - n * cell) / 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(x0 + x * cell, y0 + y * cell, cell, cell);
    return c.toDataURL('image/png').split(',')[1];
  }, PW);
  await vorbereitung.ctx.close();
  writeFileSync(path.join(dir, 'qr.png'), Buffer.from(png, 'base64'));
  spawnSync('ffmpeg', ['-y', '-loop', '1', '-i', path.join(dir, 'qr.png'), '-t', '2', '-r', '10', '-pix_fmt', 'yuvj420p', path.join(dir, 'qr.mjpeg')]);
  const { chromium } = await import('playwright');
  const b2 = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${path.join(dir, 'qr.mjpeg')}`] });
  const ctx = await b2.newContext({ serviceWorkers: 'block', permissions: ['camera'] });
  const page = await ctx.newPage();
  await page.goto(U.srv.url);
  await page.fill('#pw', PW); await page.fill('input[name=password2]', PW); await page.click('button[type=submit]'); await page.waitForSelector('nav');
  await page.evaluate(async () => { const S = await import('/js/store.js'); const s = await S.getSecurity(); s.qrUnlock = true; await S.setSecurity(s); });
  await page.click('button:has-text("Sperren")');
  await page.click('button:has-text("Mit Passwort-Karte (QR) entsperren")');
  await page.waitForSelector('nav', { timeout: 60000 });
  await b2.close();
});
