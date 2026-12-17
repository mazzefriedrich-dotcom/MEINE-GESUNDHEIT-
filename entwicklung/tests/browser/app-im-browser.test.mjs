// Startet die echte App in einem Chromium-Browser (ohne Fenster) und prüft sie von außen.
// Jeder Versuch, einen fremden Server zu erreichen, lässt den Test scheitern.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { WEB, TESTDATEN } from '../unit/_pfad.mjs';
import { starteServer } from '../../werkzeuge/server.mjs';

const { chromium } = await import('playwright');
const PW = 'Pruef-Testpasswort-2026';
const MARKER = 'ERFUNDEN-MUSTERFRAU-4711-Kalium';
let browser, srv, base;
const fremdeAnfragen = [];

before(async () => {
  srv = await starteServer(WEB);
  base = srv.url;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  srv?.server.close();
  assert.deepEqual(fremdeAnfragen, [], 'Die App hat versucht, fremde Server zu erreichen');
});

async function neuerKontext(opts = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...opts });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.continue();
    fremdeAnfragen.push(u.href);
    return route.abort();
  });
  const page = await ctx.newPage();
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(String(e)));
  page.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1'].includes(u.hostname) && !['blob:', 'data:'].includes(u.protocol)) fremdeAnfragen.push(u.href); });
  return { ctx, page, fehler };
}
async function tresorAnlegen(page) {
  await page.goto(base);
  await page.fill('#pw', PW);
  await page.fill('input[name=password2]', PW);
  await page.click('button[type=submit]');
  await page.waitForSelector('nav', { timeout: 30000 });
}
async function entsperren(page, pw) {
  await page.waitForSelector('#pw');
  await page.fill('#pw', pw);
  await page.click('button[type=submit]');
}
// Ruft Funktionen des App-Moduls store.js direkt im Browser auf (dieselbe Instanz, die auch die App nutzt).
// Hinweis: Die strenge Content-Security-Policy der App verbietet eval – deshalb wird die Funktion direkt übergeben.
const store = (page, fn, arg) => page.evaluate(fn, arg);

test('Erster Start: Tresor anlegen verlangt mindestens 10 Zeichen und gleiche Wiederholung', async () => {
  const { ctx, page, fehler } = await neuerKontext();
  await page.goto(base);
  await page.fill('#pw', 'kurz');
  await page.fill('input[name=password2]', 'kurz');
  await page.click('button[type=submit]');
  await page.waitForSelector('text=mindestens 10 Zeichen');
  await page.fill('#pw', PW);
  await page.fill('input[name=password2]', PW + 'x');
  await page.click('button[type=submit]');
  await page.waitForSelector('text=stimmen nicht überein');
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Daten liegen nur verschlüsselt im Browser-Speicher; Entsperren nur mit richtigem Passwort', async () => {
  const { ctx, page, fehler } = await neuerKontext();
  await tresorAnlegen(page);
  await store(page, async (m) => {
    const S = await import(new URL('js/store.js', location.href).href);
    await S.putItem({ id: S.uid(), type: 'doc', title: m, date: '2026-11-03', category: 'Befund', doctor: 'Dr. Beispiel', text: m + ' 5,6 mmol/l', notes: [], blobs: [], anonMap: {}, createdAt: Date.now() });
    await S.putBlob(new TextEncoder().encode(m + ' Bilddaten'), 'image/jpeg');
  }, MARKER);

  // Rohen Speicher (IndexedDB) auslesen und nach dem Klartext suchen
  const roh = await page.evaluate(async () => {
    const db = await new Promise((ok, err) => { const r = indexedDB.open('meine-gesundheit'); r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error); });
    const alles = [];
    for (const name of db.objectStoreNames) {
      const werte = await new Promise((ok) => { const t = db.transaction(name).objectStore(name).getAll(); t.onsuccess = () => ok(t.result); });
      const seen = new WeakSet();
      const zuText = (v) => {
        if (v instanceof Uint8Array || v instanceof ArrayBuffer) return new TextDecoder('latin1').decode(v);
        if (v && typeof v === 'object') { if (seen.has(v)) return ''; seen.add(v); return Object.values(v).map(zuText).join('|'); }
        return String(v);
      };
      alles.push(werte.map(zuText).join('\n'));
    }
    return alles.join('\n');
  });
  assert.ok(roh.length > 100, 'Speicher ist unerwartet leer');
  assert.ok(!roh.includes('ERFUNDEN-MUSTERFRAU'), 'Klartext im Browser-Speicher gefunden!');
  assert.ok(!roh.includes('mmol/l'), 'Klartext im Browser-Speicher gefunden!');
  // localStorage / sessionStorage dürfen ebenfalls nichts davon enthalten
  const ls = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  assert.ok(!ls.includes('ERFUNDEN'), 'Klartext in localStorage/sessionStorage');

  // Neu laden = gesperrt
  await page.reload();
  await page.waitForSelector('text=Entsperren');
  assert.equal(await page.locator(`text=${MARKER}`).count(), 0);

  // Falsches Passwort
  await entsperren(page, 'Falsches-Passwort-123');
  await page.waitForSelector('text=Falsches Passwort');
  assert.equal(await page.locator(`text=${MARKER}`).count(), 0);

  // Richtiges Passwort
  await entsperren(page, PW);
  await page.waitForSelector(`text=${MARKER}`, { timeout: 30000 });
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Eingeschleuster HTML-/Skript-Code in einem Dokument wird nur als Text angezeigt', async () => {
  const { ctx, page, fehler } = await neuerKontext();
  await tresorAnlegen(page);
  const boese = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>ERFUNDEN-XSS';
  await store(page, async (t) => {
    const S = await import(new URL('js/store.js', location.href).href);
    await S.putItem({ id: S.uid(), type: 'doc', title: t, date: '2026-11-03', category: 'Befund', doctor: t, text: t, notes: [], blobs: [], anonMap: {}, createdAt: Date.now() });
  }, boese);
  await page.reload();
  await entsperren(page, PW);
  await page.waitForSelector('text=ERFUNDEN-XSS', { timeout: 30000 });
  await page.locator('text=ERFUNDEN-XSS').first().click().catch(() => {});
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__xss), undefined, 'eingeschleuster Code wurde ausgeführt');
  assert.equal(await page.locator('img[src="x"]').count(), 0);
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Fehlversuche: ab dem 3. Versuch wachsende Wartezeit', async () => {
  const { ctx, page } = await neuerKontext();
  await tresorAnlegen(page);
  await store(page, async () => { const S = await import(new URL('js/store.js', location.href).href); await S.setSecurity({ intruderPhoto: false, alarm: false, wipeAfter: 0 }); });
  await page.reload();
  for (let i = 1; i <= 3; i++) {
    await entsperren(page, 'Falsch-' + i + '-xxxxxxx');
    await page.waitForSelector('text=Falsches Passwort');
  }
  assert.match(await page.locator('.err').textContent(), /Nächster Versuch in 15 Sekunden/);
  await entsperren(page, PW);
  await page.waitForSelector('text=Zu viele Fehlversuche');
  await ctx.close();
});

test('Passwortwechsel: altes Passwort geht danach nicht mehr, Daten bleiben', async () => {
  const { ctx, page } = await neuerKontext();
  await tresorAnlegen(page);
  const ok = await store(page, async (pw) => {
    const S = await import(new URL('js/store.js', location.href).href);
    await S.putItem({ id: 'w1', type: 'doc', title: 'Wechseltest', text: '', notes: [], blobs: [] });
    const r1 = await S.changePassword('falsch-falsch', 'Neues-Testpasswort-99');
    const r2 = await S.changePassword(pw, 'Neues-Testpasswort-99');
    S.lock();
    const alt = await S.unlock(pw);
    const neu = await S.unlock('Neues-Testpasswort-99');
    const items = await S.allItems();
    return { r1, r2, alt, neu, titel: items.map((i) => i.title) };
  }, PW);
  assert.deepEqual(ok, { r1: false, r2: true, alt: false, neu: true, titel: ['Wechseltest'] });
  await ctx.close();
});

test('Eindringlings-Foto wird verschlüsselt abgelegt und ist nur nach Entsperren lesbar', async () => {
  const { ctx, page } = await neuerKontext();
  await tresorAnlegen(page);
  const r = await store(page, async () => {
    const S = await import(new URL('js/store.js', location.href).href);
    await S.ensureIntruderKey();
    S.lock();
    const foto = new TextEncoder().encode('ERFUNDENES-FOTO-JPEG');
    const gespeichert = await S.addIntruder(foto);
    const gesperrt = await S.readIntruders();
    return { gespeichert, gesperrtAnzahl: gesperrt.length, anzahl: await S.intruderCount() };
  });
  assert.deepEqual(r, { gespeichert: true, gesperrtAnzahl: 0, anzahl: 1 });
  const nach = await store(page, async (pw) => {
    const S = await import(new URL('js/store.js', location.href).href); await S.unlock(pw); const l = await S.readIntruders(); return new TextDecoder().decode(l[0].bytes); }, PW);
  assert.equal(nach, 'ERFUNDENES-FOTO-JPEG');
  await ctx.close();
});

test('Test-Sicherung (.ghb) öffnen, Medikationsplan (BMP) und ePA-Export (FHIR) einlesen', async () => {
  const { ctx, page } = await neuerKontext();
  await page.goto(base);
  const ghb = readFileSync(path.join(TESTDATEN, 'sicherung_erfunden.ghb'), 'utf8');
  const bmp = readFileSync(path.join(TESTDATEN, 'medikationsplan_bmp_erfunden.xml'), 'utf8');
  const fhir = JSON.parse(readFileSync(path.join(TESTDATEN, 'epa_fhir_erfunden.json'), 'utf8'));
  const r = await page.evaluate(async ([ghb, bmp, fhir, pw]) => {
    const S = await import(new URL('js/store.js', location.href).href);
    const I = await import(new URL('js/importers.js', location.href).href);
    const { data } = await S.openPackage(pw, ghb);
    const plan = I.parseBMP(bmp);
    const epa = I.fhirToDocs(fhir);
    return { titel: data.items.map((i) => i.title), meds: plan.meds.map((m) => m.name + ' ' + m.schedule), allergie: plan.allergies, epa: epa.docs[0].text };
  }, [ghb, bmp, fhir, PW]);
  assert.equal(r.titel.length, 2);
  assert.deepEqual(r.meds, ['Ramipril 5 mg 1-0-0', 'Metformin 1000 mg 1-0-1']);
  assert.equal(r.allergie, 'Penicillin');
  assert.match(r.epa, /I10\.90/);
  assert.match(r.epa, /Kalium 5\.6 mmol\/l/);
  await ctx.close();
});

test('PDF erzeugen (jsPDF) und Text wieder auslesen (pdf.js) – offline', async () => {
  const { ctx, page } = await neuerKontext();
  await page.goto(base);
  const text = await page.evaluate(async () => {
    const I = await import(new URL('js/importers.js', location.href).href);
    await I.loadScript('lib/jspdf.umd.min.js');
    const doc = new window.jspdf.jsPDF();
    doc.text('ERFUNDEN Laufzettel Kalium 5,6 mmol/l - Fragen an die Praxis', 20, 20);
    doc.text('Zweite Zeile mit genug Text, damit keine Texterkennung noetig ist.', 20, 30);
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    return I.pdfToText(bytes, () => {});
  });
  assert.match(text, /ERFUNDEN Laufzettel Kalium 5,6/);
  await ctx.close();
});

test('Texterkennung (OCR, Deutsch) funktioniert offline', { timeout: 180000 }, async () => {
  const { ctx, page } = await neuerKontext();
  await page.goto(base);
  const text = await page.evaluate(async () => {
    const I = await import(new URL('js/importers.js', location.href).href);
    const c = document.createElement('canvas'); c.width = 1400; c.height = 260;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000'; g.font = '56px sans-serif';
    g.fillText('Kalium erhöht, Kontrolle', 40, 100); g.fillText('in vier Wochen', 40, 190);
    const t = await I.ocrImage(c);
    await I.stopOcr();
    return t;
  });
  assert.match(text, /Kalium/);
  assert.match(text, /Kontrolle/);
  await ctx.close();
});

test('Notfall-Viewer öffnet die Test-Sicherung ohne App', async () => {
  const { ctx, page, fehler } = await neuerKontext();
  await page.goto(base + 'notfall.html');
  await page.setInputFiles('#file', path.join(TESTDATEN, 'sicherung_erfunden.ghb'));
  await page.fill('#pw', 'falsch-falsch-falsch');
  await page.click('#open');
  await page.waitForFunction(() => document.getElementById('err').textContent.length > 0);
  await page.fill('#pw', PW);
  await page.click('#open');
  await page.waitForSelector('text=Praxis Dr. Beispiel', { timeout: 30000 });
  assert.deepEqual(fehler, []);
  await ctx.close();
});

test('Nach dem ersten Laden startet die App auch ganz ohne Netz (Offline-Modus)', { timeout: 120000 }, async () => {
  const { ctx, page } = await neuerKontext({ serviceWorkers: 'allow' });
  await page.goto(base);
  await page.waitForSelector('#pw');
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    for (let i = 0; i < 300 && !(await caches.keys()).length; i++) await new Promise((r) => setTimeout(r, 200));
    const c = await caches.open((await caches.keys())[0]);
    for (let i = 0; i < 300 && (await c.keys()).length < 20; i++) await new Promise((r) => setTimeout(r, 200));
    return reg.active?.state;
  });
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('#pw', { timeout: 30000 });
  await tresorAnlegen(page).catch(async () => {
    // tresorAnlegen ruft goto auf – das geht offline über den Service Worker
    throw new Error('App ließ sich offline nicht bedienen');
  });
  await ctx.close();
});
