// node --test src/domaine/feuillePrevisions.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construireFeuille, quantiteDeLigne, type LignePrevision } from './feuillePrevisions.ts';

const ligne = (nom: string, extra: Partial<LignePrevision> = {}): LignePrevision => ({
  nom,
  quantitePrevue: 10,
  quantiteCommande: null,
  commandeAuto: null,
  plateauCommandes: null,
  piecesParPlateau: null,
  derives: '',
  ...extra,
});

test('une ligne sur deux est noire, la première de chaque rayon est blanche', () => {
  const f = construireFeuille({
    titre: 'Feuille pâtissier',
    dateLongue: 'samedi 21 novembre 2026',
    sections: [
      { titre: 'Viennoiserie', lignes: [ligne('A'), ligne('B'), ligne('C'), ligne('D')] },
      { titre: 'Pâtisserie', lignes: [ligne('E'), ligne('F')] },
    ],
  });
  assert.deepEqual(f.sections[0].lignes.map((l) => l.inverse), [false, true, false, true]);
  assert.deepEqual(f.sections[1].lignes.map((l) => l.inverse), [false, true]);
});

test('une pièce : le total à produire, avec la part commandée dessous', () => {
  const q = quantiteDeLigne(ligne('Baguette', { quantitePrevue: 20, quantiteCommande: 5, commandeAuto: 3, plateauCommandes: 2 }));
  assert.equal(q.quantite, '22');
  assert.equal(q.precision, 'dont 8 commandés');
  assert.equal(q.pieces, 22);
});

test('sans commande : pas de précision', () => {
  assert.equal(quantiteDeLigne(ligne('Pain')).precision, null);
});

test('plateaux : le gros chiffre est le nombre de plateaux, les pièces dessous (LOI 2)', () => {
  const q = quantiteDeLigne(ligne('Croissant', { quantitePrevue: 53, piecesParPlateau: 16 }));
  assert.equal(q.quantite, '3 plateaux');
  assert.equal(q.supplement, '+ 5 pièces');
  assert.equal(q.precision, '= 53 pièces en tout');
  const un = quantiteDeLigne(ligne('Couque', { quantitePrevue: 16, piecesParPlateau: 16 }));
  assert.equal(un.quantite, '1 plateau');
  assert.equal(un.supplement, null, 'plateaux entiers : rien en plus');
});

test('plateaux : « 3 plateaux + 20 pièces » — les pièces en plus sont à part, en gros (03/12/2026)', () => {
  // Le manager a demandé 3 plateaux de 36 et « + 20 » : 128 pièces en base, dont 20 commandées.
  const q = quantiteDeLigne(ligne('Croissant', { quantitePrevue: 128, quantiteCommande: 20, piecesParPlateau: 36 }));
  assert.equal(q.quantite, '3 plateaux');
  assert.equal(q.supplement, '+ 20 pièces');
  assert.equal(q.precision, '= 128 pièces en tout · dont 20 commandées');
  assert.equal(quantiteDeLigne(ligne('Croissant', { quantitePrevue: 37, quantiteCommande: 1, piecesParPlateau: 36 })).supplement, '+ 1 pièce');
});

test('plateaux : la part commandée reste en pièces, les dérivés sont dits', () => {
  const q = quantiteDeLigne(
    ligne('Croissant', { quantitePrevue: 48, quantiteCommande: 0, commandeAuto: 7, piecesParPlateau: 16, derives: 'dont 7 Croissant à la pâte d’amande' }),
  );
  assert.equal(q.supplement, '+ 7 pièces');
  assert.equal(q.precision, '= 55 pièces en tout · dont 7 commandées · dont 7 Croissant à la pâte d’amande');
});

test('total et nombre de références comptés sur les lignes imprimées', () => {
  const f = construireFeuille({
    titre: 'Feuille boulanger',
    dateLongue: 'samedi 21 novembre 2026',
    sections: [
      { titre: 'Pains', lignes: [ligne('A', { quantitePrevue: 4 }), ligne('B', { quantitePrevue: 6 })] },
      { titre: 'Vide', lignes: [] },
    ],
  });
  assert.equal(f.references, 2);
  assert.equal(f.totalPieces, 10);
  assert.equal(f.sections.length, 1, 'un rayon sans ligne n’est pas imprimé');
  assert.equal(f.sousTitre, 'À produire pour le samedi 21 novembre 2026');
  assert.deepEqual(f.alertes, [], 'sans alerte : rien en tête');
});

test('R79 : les alertes « Fournil à modifier » de la journée sont portées par la feuille', () => {
  const f = construireFeuille({
    titre: 'Feuille pâtissier',
    dateLongue: 'vendredi 4 décembre 2026',
    sections: [{ titre: 'Viennoiserie', lignes: [ligne('Croissant')] }],
    alertes: ['Commande n° 2026-0412 pour demain : + 30 Croissant.'],
  });
  assert.deepEqual(f.alertes, ['Commande n° 2026-0412 pour demain : + 30 Croissant.']);
});

test('R85 : un obligatoire sans quantité sort « ? », jamais 0, et ne compte aucune pièce', () => {
  const q = quantiteDeLigne(ligne('Maton fromage', { quantitePrevue: null, aDemander: true }));
  assert.deepEqual(q, { quantite: '?', supplement: null, precision: 'à demander au manager', pieces: 0 });
});
