// node --test src/domaine/previsionsObligatoires.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  completerPrevision,
  estObligatoire,
  previsionsAPreciser,
  validerPrevisionsObligatoires,
  type PrevisionAControler,
} from './previsionsObligatoires.ts';
import { PREVISIONS_OBLIGATOIRES } from '../lib/inventaire/previsionsObligatoires.ts';

const p = (id: number, nom: string, extra: Partial<PrevisionAControler> = {}): PrevisionAControler => ({
  id,
  nom,
  quantitePrevue: null,
  quantiteCommande: null,
  commandeAuto: null,
  piecesParPlateau: null,
  ...extra,
});

test('la liste couvre la feuille pâtissier et les deux coques croquantes, sans les gosettes', () => {
  assert.equal(PREVISIONS_OBLIGATOIRES.length, 14);
  assert.ok(estObligatoire('Maton fromage', PREVISIONS_OBLIGATOIRES));
  assert.ok(estObligatoire('Coque croquant noisettes chocolat', PREVISIONS_OBLIGATOIRES));
  assert.ok(!estObligatoire('Gosette pommes', PREVISIONS_OBLIGATOIRES));
});

test('vide = à préciser, « 0 » = réponse donnée, facultatif vide = rien à dire', () => {
  const liste = [
    p(1, 'Croissant', { quantitePrevue: 0 }),
    p(2, 'Maton fromage'),
    p(3, 'Gosette pommes'),
    p(4, 'Torsade', { quantitePrevue: 12 }),
  ];
  assert.deepEqual(previsionsAPreciser(liste, PREVISIONS_OBLIGATOIRES).map((x) => x.id), [2]);
});

test('seulement la commande client : à préciser, jusqu’à ce qu’on confirme', () => {
  const beurre = p(5, 'Couque au beurre', { quantitePrevue: 6, quantiteCommande: 6, commandeAuto: 6 });
  assert.equal(previsionsAPreciser([beurre], PREVISIONS_OBLIGATOIRES).length, 1);
  assert.equal(previsionsAPreciser([beurre], PREVISIONS_OBLIGATOIRES, new Set([5])).length, 0);
  assert.equal(previsionsAPreciser([{ ...beurre, quantitePrevue: 21 }], PREVISIONS_OBLIGATOIRES).length, 0);
});

test('refus bloquant ; jusqu’à 3 produits le message compte, au-delà il le dit franchement', () => {
  const noms = ['Croissant', 'Torsade', 'Huit', 'Maton fromage'];
  const refus = (n: number) => {
    const r = validerPrevisionsObligatoires(noms.slice(0, n).map((nom, i) => p(i + 1, nom)), PREVISIONS_OBLIGATOIRES);
    assert.ok(!r.ok);
    assert.equal(r.code, 'ERR_PREVISION_OBLIGATOIRE');
    assert.equal(r.niveau, 'bloquant');
    assert.equal(r.valeurProposee, 1);
    return r.message;
  };
  assert.equal(refus(1), 'Il manque la quantité de « Croissant ».');
  assert.equal(refus(3), 'Il manque la quantité de 3 produits.');
  assert.equal(refus(4), 'Tu as oublié pas mal de produits : 4 quantités à remplir.');
  assert.ok(validerPrevisionsObligatoires([p(1, 'Croissant', { quantitePrevue: 0 })], PREVISIONS_OBLIGATOIRES).ok);
});

test('compléter : pièces et plateaux, sans commande', () => {
  assert.deepEqual(completerPrevision(p(1, 'Maton fromage'), 20), { quantitePrevue: 20, quantiteCommande: null });
  assert.deepEqual(completerPrevision(p(1, 'Maton fromage'), 0), { quantitePrevue: 0, quantiteCommande: null });
  assert.deepEqual(completerPrevision(p(1, 'Croissant', { piecesParPlateau: 36 }), 3), { quantitePrevue: 108, quantiteCommande: null });
});

test('compléter : les commandes clients s’ajoutent, comme sur l’écran Prévisions (R72)', () => {
  assert.deepEqual(completerPrevision(p(1, 'Couque au beurre', { commandeAuto: 6 }), 15), { quantitePrevue: 21, quantiteCommande: 6 });
  // 46 croissants commandés = 1 plateau + 10 ; avec 3 plateaux pour le magasin : 4 plateaux + 10.
  assert.deepEqual(completerPrevision(p(1, 'Croissant', { commandeAuto: 46, piecesParPlateau: 36 }), 3), { quantitePrevue: 154, quantiteCommande: 10 });
  // Jusqu'à 9 pièces : tolérance, rien n'est ajouté.
  assert.deepEqual(completerPrevision(p(1, 'Croissant', { commandeAuto: 9, piecesParPlateau: 36 }), 3), { quantitePrevue: 108, quantiteCommande: null });
  // « + » déjà rempli : repris tel quel, jamais compté deux fois.
  assert.deepEqual(completerPrevision(p(1, 'Couque au beurre', { commandeAuto: 6, quantiteCommande: 6, quantitePrevue: 6 }), 15), { quantitePrevue: 21, quantiteCommande: 6 });
  assert.deepEqual(completerPrevision(p(1, 'Couque au beurre', { commandeAuto: 6, quantiteCommande: 6, quantitePrevue: 6 }), 0), { quantitePrevue: 6, quantiteCommande: 6 });
});
