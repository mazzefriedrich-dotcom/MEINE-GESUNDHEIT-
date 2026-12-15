// Gemeinsame Helfer für Browser-Tests
import path from 'node:path';
import { WEB, TESTDATEN } from '../unit/_pfad.mjs';
import { starteServer } from '../../werkzeuge/server.mjs';
const { chromium } = await import('playwright');
export const PW = 'Pruef-Testpasswort-2026';
export async function umgebung(launchOpts = {}) {
  const srv = await starteServer(WEB);
  const browser = await chromium.launch(launchOpts);
  return { srv, browser, ende: async () => { await browser.close(); srv.server.close(); } };
}
export async function neueApp({ srv, browser }, ctxOpts = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...ctxOpts });
  const page = await ctx.newPage();
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(String(e)));
  await page.goto(srv.url);
  await page.fill('#pw', PW); await page.fill('input[name=password2]', PW); await page.click('button[type=submit]');
  await page.waitForSelector('nav', { timeout: 30000 });
  return { ctx, page, fehler };
}
export async function mehr(page, kachel) {
  await page.click('nav button:has-text("Mehr")');
  await page.click(`.tile:has-text("${kachel}")`);
}
export async function sicherungLaden(page, datei = 'sicherung_v1.0_alle-arten.ghb', ersetzen = true) {
  await mehr(page, 'Sicherung & Austausch');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button:has-text("📂 Datei öffnen")')]);
  await fc.setFiles(path.join(TESTDATEN, datei));
  await page.fill('.modal input[type=password]', PW);
  await page.click('.modal button:has-text("OK")');
  await page.locator(ersetzen ? '.modal button.danger' : '.modal button.ghost').last().click().catch(() => {});
  await page.waitForSelector('text=/Einträge wiederhergestellt/', { timeout: 60000 });
}
