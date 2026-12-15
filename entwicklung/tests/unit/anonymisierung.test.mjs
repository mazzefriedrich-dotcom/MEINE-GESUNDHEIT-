// Prüft die Anonymisierung (js/anon.js) mit dem erfundenen Arztbrief.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { appModul, TESTDATEN } from './_pfad.mjs';

const A = await appModul('anon.js');
const brief = readFileSync(path.join(TESTDATEN, 'arztbrief_erfunden.txt'), 'utf8');
const profil = { firstName: 'Erika', lastName: 'Mustermann', birthDate: '1964-08-12', street: 'Musterweg 7', city: 'Musterstadt', zip: '12345', insuranceNo: 'X123456789' };
const alleAn = Object.fromEntries(A.DETECTORS.map((d) => [d.id, true]));

test('Name, Geburtsdatum, Versichertennummer, Telefon und Adresse verschwinden', () => {
  const { text } = A.anonymize(brief, { profile: profil, enabled: alleAn, map: {} });
  for (const geheim of ['Erika', 'Mustermann', '12.08.1964', 'X123456789', '0123 4567890', 'Musterweg 7', '12345']) {
    assert.ok(!text.includes(geheim), `„${geheim}“ ist noch im anonymisierten Text`);
  }
  assert.ok(A.countPlaceholders(text) > 5);
});

test('Medizinischer Inhalt bleibt erhalten', () => {
  const { text } = A.anonymize(brief, { profile: profil, enabled: alleAn, map: {} });
  for (const bleibt of ['Kalium', 'Hypertonie', 'Ramipril', 'HbA1c']) assert.ok(text.includes(bleibt), `„${bleibt}“ fehlt`);
});

test('Rückübersetzung stellt die echten Angaben wieder her', () => {
  const map = {};
  const { text } = A.anonymize('Patientin: Frau Erika Mustermann, Tel. 0123 4567890', { profile: profil, enabled: alleAn, map });
  const zurueck = A.deanonymize(text, map);
  assert.ok(zurueck.includes('Erika Mustermann'));
  assert.ok(zurueck.includes('0123 4567890'));
});
