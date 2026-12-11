import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireDemandeGestion } from './demandeGestion.ts';

test('lireDemandeGestion : code et appareilManager vrai', () => {
  assert.deepEqual(lireDemandeGestion({ code: '123456', appareilManager: true }), {
    code: '123456',
    appareilManager: true,
    oublierAppareilManager: false,
  });
});

test('lireDemandeGestion : appareilManager vrai uniquement pour le booléen true', () => {
  for (const v of ['true', 1, {}, null, undefined, false]) {
    assert.equal(lireDemandeGestion({ code: 'x', appareilManager: v }).appareilManager, false);
  }
});

test('lireDemandeGestion : « Non » explicite (booléen false) oublie l’appareil manager', () => {
  assert.deepEqual(lireDemandeGestion({ code: 'x', appareilManager: false }), {
    code: 'x',
    appareilManager: false,
    oublierAppareilManager: true,
  });
});

test('lireDemandeGestion : champ absent ou autre valeur, le cookie manager n’est pas touché', () => {
  // Accord d'un déverrouillage (AccesGerant) : le champ est absent.
  assert.equal(lireDemandeGestion({ code: 'x' }).oublierAppareilManager, false);
  for (const v of ['false', 0, '', null, undefined, true, {}]) {
    assert.equal(lireDemandeGestion({ code: 'x', appareilManager: v }).oublierAppareilManager, false);
  }
});

test('lireDemandeGestion : corps illisible', () => {
  const vide = { code: null, appareilManager: false, oublierAppareilManager: false };
  assert.deepEqual(lireDemandeGestion('illisible'), vide);
  assert.deepEqual(lireDemandeGestion(null), vide);
});
