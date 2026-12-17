// Prüft die Verschlüsselungs-Bausteine der App (js/store.js) direkt, ohne Browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { appModul, TESTDATEN } from './_pfad.mjs';

const S = await appModul('store.js');
const PW = 'Pruef-Testpasswort-2026';

test('Schlüsselableitung nutzt PBKDF2-SHA256 mit 600.000 Runden', () => {
  assert.equal(S.PBKDF2_ITER, 600000);
});

test('AES-GCM: verschlüsseln und wieder entschlüsseln ergibt das Original', async () => {
  const key = await S.deriveKey(PW, crypto.getRandomValues(new Uint8Array(16)), 1000);
  const klar = new TextEncoder().encode('ERFUNDEN Kalium 5,6 mmol/l');
  const { iv, ct } = await S.encBytes(key, klar);
  assert.equal(iv.length, 12, 'IV muss 12 Byte lang sein');
  assert.ok(!Buffer.from(ct).includes(Buffer.from('Kalium')), 'Klartext darf im Geheimtext nicht vorkommen');
  assert.deepEqual(await S.decBytes(key, iv, ct), klar);
});

test('Jede Verschlüsselung nutzt einen neuen Zufalls-IV', async () => {
  const key = await S.deriveKey(PW, new Uint8Array(16), 1000);
  const a = await S.encBytes(key, new Uint8Array([1, 2, 3]));
  const b = await S.encBytes(key, new Uint8Array([1, 2, 3]));
  assert.notDeepEqual(a.iv, b.iv);
  assert.notDeepEqual(a.ct, b.ct);
});

test('Manipulierter Geheimtext wird erkannt (Authentifizierung)', async () => {
  const key = await S.deriveKey(PW, new Uint8Array(16), 1000);
  const { iv, ct } = await S.encBytes(key, new TextEncoder().encode('Test'));
  ct[0] ^= 1;
  await assert.rejects(S.decBytes(key, iv, ct));
});

test('Sicherungspaket: richtiges Passwort öffnet, falsches nicht', async () => {
  const pkg = await S.sealPackage(PW, { items: [{ id: 'x', title: 'ERFUNDEN' }] }, 'backup');
  const p = JSON.parse(pkg);
  assert.equal(p.kdf, 'PBKDF2-SHA256');
  assert.equal(p.iter, 600000);
  assert.equal(Buffer.from(p.salt, 'base64').length, 16);
  assert.ok(!pkg.includes('ERFUNDEN'), 'Paket darf keinen Klartext enthalten');
  const { kind, data } = await S.openPackage(PW, pkg);
  assert.equal(kind, 'backup');
  assert.equal(data.items[0].title, 'ERFUNDEN');
  await assert.rejects(S.openPackage('falsches-passwort', pkg), /Falsches Passwort/);
});

test('Mitgelieferte Test-Sicherung lässt sich mit dem Testpasswort öffnen', async () => {
  const text = readFileSync(path.join(TESTDATEN, 'sicherung_erfunden.ghb'), 'utf8');
  const { kind, data } = await S.openPackage(PW, text);
  assert.equal(kind, 'backup');
  assert.equal(data.items.length, 2);
  await assert.rejects(S.openPackage('Pruef-Testpasswort-2025', text));
});

test('Fremde Dateien werden abgelehnt', async () => {
  await assert.rejects(S.openPackage(PW, JSON.stringify({ app: 'andere-app' })), /Keine Datei dieser App/);
});
