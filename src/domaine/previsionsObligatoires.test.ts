// node --test src/domaine/previsionsObligatoires.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estObligatoire, previsionsManquantes, validerPrevisionsObligatoires } from './previsionsObligatoires.ts';
import { PREVISIONS_OBLIGATOIRES } from '../lib/inventaire/previsionsObligatoires.ts';

const produits = [
  { id: 1, nom: 'Croissant' },
  { id: 2, nom: 'Coque croquant amandes cerise' },
  { id: 3, nom: 'Gosette pommes' },
  { id: 4, nom: 'Maton fromage' },
];

test('la liste couvre la feuille pâtissier et les deux coques croquantes, sans les gosettes', () => {
  assert.equal(PREVISIONS_OBLIGATOIRES.length, 14);
  assert.ok(estObligatoire('Maton fromage', PREVISIONS_OBLIGATOIRES));
  assert.ok(estObligatoire('Coque croquant noisettes chocolat', PREVISIONS_OBLIGATOIRES));
  assert.ok(!estObligatoire('Gosette pommes', PREVISIONS_OBLIGATOIRES));
});

test('vide = manquant, « 0 » = réponse donnée', () => {
  const manquants = previsionsManquantes(produits, { 1: '0', 2: '', 3: '', 4: '12' }, PREVISIONS_OBLIGATOIRES);
  assert.deepEqual(manquants.map((p) => p.id), [2]);
});

test('un produit facultatif vide ne bloque pas', () => {
  const r = validerPrevisionsObligatoires(produits, { 1: '5', 2: '0', 4: '3' }, PREVISIONS_OBLIGATOIRES);
  assert.equal(r.ok, true);
});

test('refus bloquant, noms dans l’ordre, sortie vers le premier produit', () => {
  const r = validerPrevisionsObligatoires(produits, {}, PREVISIONS_OBLIGATOIRES);
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.equal(r.code, 'ERR_PREVISION_OBLIGATOIRE');
  assert.equal(r.niveau, 'bloquant');
  assert.equal(r.champ, 'produit:1');
  assert.equal(r.valeurProposee, 1);
  assert.match(r.message, /3 produits : Croissant, Coque croquant amandes cerise, Maton fromage/);
});
