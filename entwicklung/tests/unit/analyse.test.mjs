// Prüft die Offline-Analyse (js/analyze.js) und den Kalender-Export (js/ics.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { appModul, TESTDATEN } from './_pfad.mjs';

const AN = await appModul('analyze.js');
const ICS = await appModul('ics.js');
const brief = readFileSync(path.join(TESTDATEN, 'arztbrief_erfunden.txt'), 'utf8');

test('Zahlen im deutschen Format werden richtig gelesen', () => {
  assert.equal(AN.num('5,6'), 5.6);
  assert.equal(AN.num('1.234,5'), 1234.5);
  assert.ok(Number.isNaN(AN.num(null)));
});

test('Laborwerte werden erkannt (Kalium erhöht)', () => {
  const labs = AN.findLabs(brief);
  const k = labs.find((l) => /kalium/i.test(JSON.stringify(l)));
  assert.ok(k, 'Kalium wurde nicht erkannt');
  assert.ok(JSON.stringify(k).includes('5.6') || JSON.stringify(k).includes('5,6'));
});

test('ICD-Codes werden erkannt', () => {
  const s = JSON.stringify(AN.findICD(brief));
  assert.ok(s.includes('I10'), 'I10 fehlt');
  assert.ok(s.includes('E11'), 'E11 fehlt');
});

test('Gesamtanalyse läuft ohne Fehler und findet Medikamente', () => {
  const kb = AN.buildKB([]);
  const r = AN.analyze(brief, kb);
  assert.ok(r && typeof r === 'object');
  const s = JSON.stringify(r);
  assert.ok(/Ramipril/i.test(s), 'Ramipril nicht erkannt');
  assert.ok(/Metformin/i.test(s), 'Metformin nicht erkannt');
});

test('Briefdatum wird erkannt, Geburtsdatum nicht verwechselt', () => {
  const d = AN.detectLetterDate(brief, { birthDate: '1964-08-12', today: '2026-12-12' });
  assert.equal(typeof d === 'string' ? d : d?.date, '2026-11-03');
});

test('Kalenderdatei (.ics) ist gültig aufgebaut, neutraler Titel verbirgt Inhalt', () => {
  const r = [{ id: 't1', title: 'Kontrolle Nierenwerte', neutralTitle: 'Termin', date: '2026-12-01', time: '09:30', note: 'Kalium', repeat: 'none' }];
  const ics = ICS.buildICS(r);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.match(ics, /DTSTART:20261201T093000/);
  assert.match(ics, /SUMMARY:Kontrolle Nierenwerte/);
  const neutral = ICS.buildICS(r, { neutral: true });
  assert.ok(!neutral.includes('Niere') && !neutral.includes('Kalium'), 'neutraler Export verrät Inhalt');
});

test('Laborwerte: getrennte Richtwerte für Frauen und Männer werden nach Profil gewählt', async () => {
  const An = await appModul('analyze.js');
  const lab = { k: 'x', lo: 1, hi: 10, w: [1, 5], m: [2, 10] };
  An.setPatient({ sex: 'w' }); assert.deepEqual([An.labRange(lab).lo, An.labRange(lab).hi], [1, 5]);
  An.setPatient({ sex: 'm' }); assert.deepEqual([An.labRange(lab).lo, An.labRange(lab).hi], [2, 10]);
  An.setPatient({}); assert.match(An.labRange(lab).note, /Geschlecht im Profil/);
  assert.equal(An.labRange({ lo: 3, hi: 4 }).lo, 3);
});
