// Wissenslisten: jede Liste wird genau einmal eingelesen, keine doppelten Einträge
import test from 'node:test';
import assert from 'node:assert/strict';
import { appModul } from './_pfad.mjs';
const K = await appModul('knowledge.js');
const K2 = await appModul('knowledge2.js');

test('Wissenslisten aus knowledge2.js werden genau einmal übernommen', () => {
  for (const [liste, mehr] of [[K.INTERACTIONS, K2.MORE_INTERACTIONS], [K.LABS, K2.MORE_LABS], [K.MEDS, K2.MORE_MEDS]]) {
    const vorkommen = mehr.map((x) => liste.filter((y) => y === x).length);
    assert.ok(vorkommen.every((n) => n === 1), 'Eintrag fehlt oder ist doppelt');
  }
});
test('Keine doppelten Laborwerte, Medikamente oder Wechselwirkungen', () => {
  const doppelt = (arr) => arr.filter((x, i) => arr.indexOf(x) !== i);
  assert.deepEqual(doppelt(K.LABS.map((l) => l.k)), []);
  assert.deepEqual(doppelt(K.MEDS.map((m) => m.n.toLowerCase())), []);
  assert.deepEqual(doppelt(K.INTERACTIONS.map((x) => JSON.stringify([x[0], x[1]]))), []);
});

test('Prüfergebnisse Labor: Frau/Mann, Labor-eigener Bereich, Vitamin D, SpO2', async () => {
  const A = await appModul('analyze.js');
  const lab = (k) => K.LABS.find((l) => l.k === k);
  assert.equal(A.labRange(lab('ggt'), 'w').hi, 38);
  assert.equal(A.labRange(lab('ggt'), 'm').hi, 55);
  assert.equal(lab('vitd').hi, 40);
  assert.equal(lab('spo2').lo, 95);
  for (const k of ['ft3', 'stfr', 'tpo', 'trak', 'ccp', 'fol']) assert.equal(A.labRange(lab(k)).none, true, k);
  A.setPatient({ sex: 'w' });
  const r = A.findLabs('fT3 9,9 pg/ml');
  assert.equal(r[0].status, 'unklar');
  A.setPatient({});
});

test('Prüfergebnisse Wechselwirkungen: alle Schlüssel vorhanden, Korrekturen wirksam', async () => {
  const A = await appModul('analyze.js');
  const { VERIFIED } = await appModul('verified.js');
  const keys = new Set(K.INTERACTIONS.map(([a, b]) => A.interKey(a, b)));
  assert.deepEqual(Object.keys(VERIFIED.inter).filter((k) => !keys.has(k)), []);
  const med = (n) => K.MEDS.find((m) => m.n === n);
  const ass = A.interactionsFor([med('Acetylsalicylsäure'), med('Ibuprofen')]).map((x) => x.msg);
  assert.ok(ass.some((m) => /herzschützende/.test(m)));
  assert.ok(!ass.some((m) => /Zwei NSAR/.test(m)));
  assert.ok(A.interactionsFor([med('Ibuprofen'), med('Diclofenac')]).some((x) => /Zwei NSAR/.test(x.msg)));
  assert.ok(!keys.has('cannabis|benzodiazepin') && !keys.has('glp1|pille'));
  assert.equal(A.interactionsFor([med('Metoclopramid'), med('Haloperidol')]).filter((x) => /QT/.test(x.msg)).length, 0);
});

test('Geprüfte Medikamente: jeder Schlüssel gehört zu einem eingebauten Medikament', async () => {
  const { VERIFIED } = await appModul('verified.js');
  const namen = new Set(K.MEDS.map((m) => m.n));
  assert.deepEqual(Object.keys(VERIFIED.med).filter((n) => !namen.has(n)), []);
  assert.ok(Object.keys(VERIFIED.med).length >= 150);
  assert.ok(K.MEDS.find((m) => m.n === 'Fexofenadin').tip);
});
test('Geprüfte Begriffe: Schlüssel passen, Korrekturen und Empfehlung wirksam', async () => {
  const { VERIFIED } = await appModul('verified.js');
  const namen = new Set(K.BUILTIN_TERMS.map((x) => x.t));
  assert.deepEqual([...Object.keys(VERIFIED.term), ...Object.keys(VERIFIED.term1)].filter((n) => !namen.has(n)), []);
  assert.ok(Object.keys(VERIFIED.term).length >= 280);
  assert.ok(!Object.keys(VERIFIED.term).some((n) => n in VERIFIED.term1), 'Begriff in beiden Listen');
  const t = (n) => K.BUILTIN_TERMS.find((x) => x.t === n);
  assert.match(t('Ileus').e, /Darmlähmung/);
  assert.doesNotMatch(t('Osteopenie').e, /Vorstufe/);
  assert.match(t('Medikationsplan').e, /4 Wochen/);
  assert.match(t('Retard').tip, /nicht teilen/);
  assert.doesNotMatch(t('Retard').e, /teilen/);
});
test('Geprüfte Abkürzungen: Schlüssel passen, Mehrdeutigkeiten genannt', async () => {
  const { VERIFIED } = await appModul('verified.js');
  const namen = new Set(K.BUILTIN_ABBR.map((x) => x.t));
  assert.deepEqual([...Object.keys(VERIFIED.abbr), ...Object.keys(VERIFIED.abbr1), ...VERIFIED.abbrPlain].filter((n) => !namen.has(n)), []);
  assert.ok(Object.keys(VERIFIED.abbr).length >= 95);
  const a = (n) => K.BUILTIN_ABBR.find((x) => x.t === n).e;
  assert.match(a('Tx'), /Transplantation/);
  assert.match(a('HWI'), /Hinterwandinfarkt/);
  assert.match(a('KM'), /Knochenmark/);
  assert.match(a('MDK'), /heute MD/);
  assert.match(a('1-0-1'), /zur Nacht/);
});
test('Wortbausteine: Prüfstand wird angezeigt, Ileum nicht mit Ileus verwechselt', async () => {
  const { VERIFIED } = await appModul('verified.js');
  const { decodeWord } = await appModul('analyze.js');
  for (const art of ['prefix', 'root', 'suffix']) {
    const namen = new Set(K.PARTS[art].map(([b]) => b));
    assert.deepEqual([...Object.keys(VERIFIED.part[art]), ...Object.keys(VERIFIED.part1[art])].filter((b) => !namen.has(b)), [], art);
  }
  assert.ok(decodeWord('Gastritis').every((p) => !/\(/.test(p)), 'geprüfte Bausteine ohne Vermerk');
  assert.match(K.PARTS.root.find(([b]) => b === 'ile')[1], /Ileus = Darmverschluss/);
});
test('Medikamente mit nur einer Quelle: unsichere Halbsätze gestrichen', async () => {
  const { VERIFIED } = await appModul('verified.js');
  const m = (n) => K.MEDS.find((x) => x.n === n);
  assert.doesNotMatch(m('Sacubitril/Valsartan').b, /36/);
  assert.doesNotMatch(m('Heparin').b, /Blutplättchen/);
  assert.doesNotMatch(m('Linagliptin').b, /Nierenschwäche/);
  assert.doesNotMatch(m('Folsäure').b + m('Folsäure').f, /MTX|Methotrexat/);
  assert.match(m('Nitrendipin').tip, /Grapefruit/);
  assert.ok(Object.keys(VERIFIED.med1).every((n) => m(n) && !(n in VERIFIED.med)));
});
