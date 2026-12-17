// Medikamente: Plan ohne Code (PDF) einlesen, mit alter Liste vergleichen, Verlauf und Abgesetzte
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { umgebung, neueApp, sicherungLaden, mehr } from './_app.mjs';
let U;
before(async () => { U = await umgebung(); });
after(async () => { await U.ende(); });
const meds = (page) => page.evaluate(async () => (await (await import('/js/store.js')).allItems()).filter((i) => i.type === 'med'));

test('PDF-Medikationsliste ohne Code: Vorschläge, Vergleich, Absetzen, Verlauf', { timeout: 120000 }, async () => {
  const { ctx, page, fehler } = await neueApp(U);
  await sicherungLaden(page); // enthält Metoprolol 47,5 mg 1-0-0 und Ramipril 5 mg 1-0-0
  const bytes = await page.evaluate(async () => {
    const I = await import('/js/importers.js');
    await I.loadScript('lib/jspdf.umd.min.js');
    const d = new window.jspdf.jsPDF();
    ['Medikationsliste ERFUNDEN Stand 01.12.2026', 'Metoprololsuccinat 47,5 mg Tablette 1-0-1', 'Pantoprazol 40 mg 1-0-0 Magenschutz', 'Xyzomab 20 mg Fertigspritze 0-0-1'].forEach((t, i) => d.text(t, 20, 20 + i * 10));
    return [...new Uint8Array(d.output('arraybuffer'))];
  });
  const datei = path.join(mkdtempSync(path.join(tmpdir(), 'mg-')), 'plan.pdf');
  writeFileSync(datei, Buffer.from(bytes));
  await mehr(page, 'Meine Medikamente');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button:has-text("Plan/Liste als PDF")')]);
  await fc.setFiles(datei);
  await page.waitForSelector('.modal:has-text("Plan prüfen")', { timeout: 60000 });
  const txt = await page.textContent('.modal');
  assert.match(txt, /geändert/); assert.match(txt, /neu/); assert.match(txt, /Ramipril/);
  assert.match(txt, /nicht im eingebauten Wissen/);
  await page.click('.modal button:has-text("Übernehmen"):not(:has-text("Plan"))');
  await page.waitForSelector('text=/als abgesetzt markiert/');
  const m = await meds(page);
  const meto = m.find((x) => /Metoprolol/.test(x.name));
  assert.equal(meto.schedule, '1-0-1');
  assert.equal(meto.history[0].schedule, '1-0-0');
  assert.ok(m.find((x) => x.name === 'Pantoprazol' && !x.until));
  assert.ok(m.find((x) => x.name === 'Ramipril').until, 'Ramipril sollte abgesetzt sein');
  assert.ok(m.find((x) => x.name === 'Xyzomab'));
  // Abgesetzt-Tab und Verlauf
  await page.click('.tabs button:has-text("Abgesetzt")');
  assert.match(await page.textContent('main'), /Ramipril/);
  await page.click('.tabs button:has-text("Verlauf")');
  assert.ok(await page.locator('.tl-row').count() >= 3);
  // Laufzettel/Zusammenfassung nutzen nur aktuelle Medikamente
  await page.click('nav button:has-text("Laufzettel")');
  assert.match(await page.textContent('main'), /Medikamentenliste aufnehmen \(3\)/);
  assert.deepEqual(fehler, []);
  await ctx.close();
});
