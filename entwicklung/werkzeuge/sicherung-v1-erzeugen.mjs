// Einmalig mit dem Stand v1.0 (Commit b840dcf) ausgeführt: legt mit der ECHTEN alten App eine
// Sicherung mit allen Eintragsarten an. Spätere Versionen müssen diese Datei einlesen können.
// Aufruf: MG_WEB=<Ordner der alten App> node werkzeuge/sicherung-v1-erzeugen.mjs
import { writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { starteServer } from './server.mjs';
import { WEB, TESTDATEN } from '../tests/unit/_pfad.mjs';
const { chromium } = await import('playwright');
const PW = 'Pruef-Testpasswort-2026';
const srv = await starteServer(WEB);
const browser = await chromium.launch();
const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('Seitenfehler', e));
await page.goto(srv.url);
await page.fill('#pw', PW); await page.fill('input[name=password2]', PW); await page.click('button[type=submit]');
await page.waitForSelector('nav', { timeout: 30000 });
const png = [...readFileSync(path.join(WEB, 'icons/icon-192.png'))];
await page.evaluate(async (png) => {
  const S = await import('/js/store.js');
  const t = Date.UTC(2026, 10, 3);
  const blob = await S.putBlob(new Uint8Array(png), 'image/png');
  const items = [
    { id: 'profile', type: 'profile', firstName: 'Erika', lastName: 'Mustermann', birthDate: '1950-01-01', allergies: 'ERFUNDEN: Penicillin', bloodType: 'A+', diagnoses: 'ERFUNDEN: Bluthochdruck', emergency: 'ERFUNDEN: Max 0000 1', createdAt: t },
    { id: 'settings', type: 'settings', autolock: 5, lockOnHide: true, neutralIcs: true, folders: ['Kardiologie'], lastBackup: t },
    { id: 'v1doc01', type: 'doc', title: '03.11.2026 – Praxis Dr. Beispiel – Arztbrief', date: '2026-11-03', category: 'Arztbrief', doctor: 'Dr. med. Max Beispiel', folder: 'Kardiologie',
      text: 'ERFUNDEN: Kalium 5,6 mmol/l 3,5 - 5,1 H. Ferritin 250 ng/ml. Kontrolle in 4 Wochen.', notes: [{ t, text: 'Notiz alt' }], blobs: [{ id: blob, mime: 'image/png', name: 'seite1.png' }], anonMap: {}, storage: 'Ordner blau', createdAt: t },
    { id: 'v1doc02', type: 'doc', title: '01.11.2026 – Labor Musterstadt – Laborbefund', date: '2026-11-01', category: 'Labor', doctor: 'Labor Musterstadt', text: 'ERFUNDEN: HbA1c 7,4 % 4,0 - 6,0 H', notes: [], blobs: [], anonMap: {}, createdAt: t },
    { id: 'v1med01', type: 'med', name: 'Metoprolol', dose: '47,5 mg', schedule: '1-0-0', reason: 'Blutdruck', since: '2025-01-01', note: '', createdAt: t },
    { id: 'v1med02', type: 'med', name: 'Ramipril', dose: '5 mg', schedule: '1-0-0', reason: 'Blutdruck', since: '', note: '', createdAt: t },
    { id: 'v1con01', type: 'contact', name: 'Praxis Dr. Beispiel', role: 'Hausarzt/Hausärztin', person: '', phone: '0000 123456', email: '', address: 'Musterweg 1', hours: '', note: '', createdAt: t },
    { id: 'v1rem01', type: 'reminder', title: 'Blutabnahme', date: '2026-12-01', time: '08:00', repeat: 'none', note: '', neutralTitle: 'Erinnerung', alarm: 30, createdAt: t },
    { id: 'v1vac01', type: 'vacc', name: 'Grippe (Influenza)', date: '2026-10-15', years: 1, note: '', createdAt: t },
    { id: 'v1dia01', type: 'diary', date: '2026-11-02', text: 'ERFUNDEN: Kopfschmerz', severity: '4', createdAt: t },
    { id: 'v1kb001', type: 'kb', kind: 'note', t: 'Kontrastmittel', a: [], e: 'ERFUNDEN: Metformin vorher absprechen', g: [], f: '', src: 'eigener Eintrag', createdAt: t },
  ];
  for (const it of items) await S.putItem(it);
}, png);
await page.reload();
await page.fill('#pw', PW); await page.click('button[type=submit]');
await page.waitForSelector('nav');
await page.click('nav button:has-text("Mehr")');
await page.click('text=Sicherung & Austausch');
await page.click('text=Sicherung exportieren');
await page.fill('.modal input[type=password] >> nth=0', PW);
await page.fill('.modal input[type=password] >> nth=1', PW);
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal button:has-text("OK")')]);
const ziel = path.join(TESTDATEN, 'sicherung_v1.0_alle-arten.ghb');
await dl.saveAs(ziel);
console.log('geschrieben', ziel);
await browser.close(); srv.server.close();
