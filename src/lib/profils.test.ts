// src/lib/profils.test.ts — écrans visibles selon le profil (assistant du manager, 12/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFINITIONS, ECRAN_ASSISTANT, ecranAutorise, ecransVisibles } from './profils.ts';

test('assistant absent (clé non configurée) : l’entrée n’apparaît pas chez le manager', () => {
  assert.ok(!ecransVisibles('manager', false).includes(ECRAN_ASSISTANT));
});

test('assistant disponible : l’entrée est juste après les brouillons, sous « Plus »', () => {
  const ecrans = ecransVisibles('manager', true);
  assert.equal(ecrans.indexOf(ECRAN_ASSISTANT), ecrans.indexOf('/brouillons') + 1);
  // Les quatre onglets du manager ne bougent pas.
  assert.deepEqual(ecrans.slice(0, 4), DEFINITIONS.manager.ecrans.slice(0, 4));
  assert.ok(!ecrans.slice(0, 4).includes(ECRAN_ASSISTANT));
});

test('tablette du vendeur : rien de nouveau, même assistant disponible', () => {
  assert.ok(!ecransVisibles('vendeur', true).includes(ECRAN_ASSISTANT));
  assert.deepEqual(ecransVisibles('vendeur', true), DEFINITIONS.vendeur.ecrans);
  assert.equal(ecranAutorise('vendeur', ECRAN_ASSISTANT), false);
});

test('le manager peut ouvrir /assistant (la page dit elle-même si l’assistant manque)', () => {
  assert.equal(ecranAutorise('manager', ECRAN_ASSISTANT), true);
});
