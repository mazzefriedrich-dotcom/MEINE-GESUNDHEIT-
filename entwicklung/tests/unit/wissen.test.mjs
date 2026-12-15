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
