// Notfall-Infokarte: eine Seite + Karte zum Ausschneiden, Stand-Datum wird gemerkt
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
const POPPLER = spawnSync('pdftotext', ['-v']).status === 0; // pdftotext/pdfinfo (poppler-utils) zum Lesen der PDFs
import { umgebung, neueApp, sicherungLaden, mehr } from './_app.mjs';
let U;
before(async () => { U = await umgebung(); });
after(async () => { await U.ende(); });

test('Notfall-Infokarte wird als PDF erzeugt und merkt sich den Stand', { timeout: 120000, skip: !POPPLER && 'pdftotext fehlt (poppler-utils)' }, async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await sicherungLaden(page);
  await page.click('nav button:has-text("Mehr")');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.tile:has-text("Notfall-Infokarte")')]);
  const datei = await dl.path();
  if (process.env.MG_KEEP) execFileSync('cp', [datei, process.env.MG_KEEP]);
  const txt = execFileSync('pdftotext', ['-layout', datei, '-']).toString();
  assert.match(txt, /NOTFALL-INFORMATION/);
  assert.match(txt, /NOTFALL-INFO\b/);
  assert.match(txt, /Metoprolol/);
  assert.match(txt, /Stand \d{1,2}\.\d{1,2}\.\d{4}/);
  const seiten = execFileSync('pdfinfo', [datei]).toString().match(/Pages:\s+(\d+)/)[1];
  assert.equal(seiten, '1');
  await page.waitForSelector('.tile:has-text("Zuletzt gedruckt am")');
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Notfall-Anleitung und „Über diese App“ (vor dem Passwort nur Name/E-Mail)', { timeout: 120000, skip: !POPPLER && 'pdftotext fehlt (poppler-utils)' }, async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await page.click('nav button:has-text("Mehr")');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.tile:has-text("Notfall-Anleitung")')]);
  const txt = execFileSync('pdftotext', [await dl.path(), '-']).toString();
  assert.match(txt, /Passwort vergessen/); assert.match(txt, /Stick verloren/);
  await page.click('.tile:has-text("Über diese App")');
  await page.fill('.card textarea', 'Musterweg 1, 12345 Musterstadt');
  await page.fill('.card input[type=tel]', '0000 123');
  await page.click('button:has-text("Speichern")');
  await page.waitForSelector('text=Gespeichert.');
  await page.reload();
  await page.click('button:has-text("Über diese App")');
  const sichtbar = await page.textContent('.modal');
  assert.doesNotMatch(sichtbar, /Musterweg|0000 123/);
  assert.deepEqual(fehler, []);
  await ctx.close();
});
