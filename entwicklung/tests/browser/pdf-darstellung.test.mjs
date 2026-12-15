// pdf.js 6: Seiten werden gezeichnet (nötig für eingescannte PDFs ohne Textebene)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WEB } from '../unit/_pfad.mjs';
import { starteServer } from '../../werkzeuge/server.mjs';
const { chromium } = await import('playwright');
let browser, srv;
before(async () => { srv = await starteServer(WEB); browser = await chromium.launch(); });
after(async () => { await browser?.close(); srv?.server.close(); });

test('PDF-Seite wird gezeichnet (Bild-PDF wie vom Scanner)', async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const fehler = []; page.on('pageerror', (e) => fehler.push(String(e)));
  await page.goto(srv.url + 'index.html');
  const r = await page.evaluate(async () => {
    const I = await import(new URL('js/importers.js', location.href).href);
    await I.loadScript('lib/jspdf.umd.min.js');
    const c = document.createElement('canvas'); c.width = 800; c.height = 200;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 200); g.fillStyle = '#000'; g.fillRect(100, 50, 600, 100);
    const doc = new window.jspdf.jsPDF();
    doc.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 10, 10, 190, 47);
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const box = document.createElement('div');
    await I.renderPdfPages(bytes, box);
    const cv = box.querySelector('canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let dunkel = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 60) dunkel++;
    return { seiten: box.children.length, dunkel };
  });
  assert.equal(r.seiten, 1);
  assert.ok(r.dunkel > 1000, 'Seite blieb leer');
  assert.deepEqual(fehler, []);
  await ctx.close();
});
