// Tableau de bord « quoi produire » : verdicts sur plusieurs soirs comptés, inconnu ≠ zéro,
// fermé ≠ pas compté, pièces et poids jamais mélangés.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FENETRE_SOIRS_COMPTES,
  MIN_SOIRS_POUR_COMPARER,
  MIN_SOIRS_POUR_VERDICT,
  compterSoirs,
  deciderProduits,
  decouperFenetres,
  etatDuSoir,
  etatsDesJours,
  historiqueDuProduit,
  moyenneParSoir,
  prevuDuSoir,
  resumerRayon,
  soirsComptes,
  verdictDesSoirs,
  type ComptageSoir,
} from './decisionsRestes.ts';
import { decalerJours, type JourFerme } from './calendrier.ts';

/** La fermeture hebdomadaire vient des données ; ici, le 2e jour de la semaine ISO. */
const FERMETURES: JourFerme[] = [{ nature: 'hebdomadaire', jourSemaineIso: 2, libelle: 'mardi' }];

/** Les 8 soirs comptés de l'export réel (20 → 28/11/2026, le 24 fermé). */
const SOIRS = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28'];

const soir = (quantiteRestante: number | null, pasSorti?: boolean) => ({ quantiteRestante, pasSorti });

let prochainId = 1;
/** Un produit et ses restes, un par soir de `dates` (null = pas compté ce soir-là). */
function produit(
  nom: string,
  categorie: string,
  restes: readonly (number | null)[],
  dates: readonly string[] = SOIRS,
  unite?: string,
): ComptageSoir[] {
  const produitId = prochainId++;
  return restes.map((quantiteRestante, i) => ({ date: dates[i], produitId, nom, categorie, unite, quantiteRestante }));
}

test('soirs comptés : seulement les dates où au moins un reste est compté, triées', () => {
  const lignes = [
    ...produit('Baguette blanche', 'Pains', [13, 35], ['2026-11-21', '2026-11-20']),
    // Le soir en cours : des lignes existent (prévisions), aucun reste compté → pas un soir compté.
    ...produit('Croissant', 'Viennoiserie', [null], ['2026-11-29']),
  ];
  assert.deepEqual(soirsComptes(lignes), ['2026-11-20', '2026-11-21']);
});

test('fenêtres : les 7 derniers soirs comptés, puis ceux d’avant', () => {
  assert.equal(FENETRE_SOIRS_COMPTES, 7);
  const f = decouperFenetres(SOIRS);
  assert.deepEqual(f.fenetre, SOIRS.slice(1));
  assert.deepEqual(f.precedente, ['2026-11-20']);
  assert.deepEqual(decouperFenetres(SOIRS.slice(0, 3)), { fenetre: SOIRS.slice(0, 3), precedente: [] });
  assert.deepEqual(decouperFenetres([]), { fenetre: [], precedente: [] });
  assert.deepEqual(decouperFenetres(SOIRS, 0), { fenetre: [], precedente: [] });
});

test('jours de la bande : un jour fermé n’est pas « pas encore compté »', () => {
  const jours = etatsDesJours('2026-11-23', '2026-11-29', SOIRS, FERMETURES);
  assert.deepEqual(
    jours.map((j) => j.etat),
    ['compte', 'ferme', 'compte', 'compte', 'compte', 'compte', 'non_compte'],
  );
  assert.equal(jours[1].date, '2026-11-24');
  // Sans la liste des fermetures (réseau), rien n'est inventé : le jour est « pas compté ».
  assert.equal(etatsDesJours('2026-11-24', '2026-11-24', SOIRS, [])[0].etat, 'non_compte');
  // Un comptage fait un jour fermé reste un comptage.
  assert.equal(etatsDesJours('2026-11-24', '2026-11-24', ['2026-11-24'], FERMETURES)[0].etat, 'compte');
  // Bornes inversées : aucune boucle, aucune ligne.
  assert.deepEqual(etatsDesJours('2026-11-29', '2026-11-20', SOIRS, FERMETURES), []);
});

test('état d’un soir : inconnu ≠ zéro, « pas sorti » prime sur le zéro, un reste prouve la sortie', () => {
  assert.equal(etatDuSoir(soir(4)), 'reste');
  assert.equal(etatDuSoir(soir(0)), 'zero');
  assert.equal(etatDuSoir(soir(null)), 'non_compte');
  assert.equal(etatDuSoir(undefined), 'non_compte');
  assert.equal(etatDuSoir(soir(0, true)), 'pas_sorti');
  assert.equal(etatDuSoir(soir(null, true)), 'pas_sorti');
  assert.equal(etatDuSoir(soir(3, true)), 'reste');
  assert.deepEqual(compterSoirs([soir(4), soir(0), soir(null), soir(0, true), undefined]), {
    sortis: 2,
    avecReste: 1,
    aZero: 1,
    pasSortis: 1,
  });
});

test('verdict « reste chaque soir » : au plus un soir à zéro (Harcha smida, export réel)', () => {
  assert.equal(verdictDesSoirs([10, 4, 19, 9, 10, 8, 4].map((n) => soir(n))), 'reste_chaque_soir');
  assert.equal(verdictDesSoirs([10, 0, 19, 9, 10, 8, 4].map((n) => soir(n))), 'reste_chaque_soir');
  assert.equal(verdictDesSoirs([10, 0, 19, 0, 10, 8, 4].map((n) => soir(n))), 'irregulier');
});

test('verdict « presque toujours vide » : du reste un ou deux soirs seulement', () => {
  assert.equal(verdictDesSoirs([0, 0, 3, 0, 0, 0, 0].map((n) => soir(n))), 'presque_toujours_vide');
  assert.equal(verdictDesSoirs([0, 2, 3, 0, 0, 0, 0].map((n) => soir(n))), 'presque_toujours_vide');
  assert.equal(verdictDesSoirs([0, 2, 3, 0, 1, 0, 0].map((n) => soir(n))), 'irregulier');
});

test('verdict « irrégulier » : un chiffre d’un soir ne suffit pas (Baguette blanche, export réel)', () => {
  assert.equal(verdictDesSoirs([35, 10, 0, 53, 38, 57, 0].map((n) => soir(n))), 'irregulier');
});

test('verdict « pas fait » : zéro tous les soirs — et jamais « presque toujours vide »', () => {
  assert.equal(verdictDesSoirs([0, 0, 0, 0, 0, 0, 0].map((n) => soir(n))), 'pas_fait');
  // Un soir non compté au milieu ne change rien.
  assert.equal(verdictDesSoirs([0, 0, null, 0, 0, 0, 0].map((n) => soir(n))), 'pas_fait');
});

test('« pas sorti » explicite : prime sur la déduction par les zéros', () => {
  // Coché « pas sorti » tous les soirs : pas fait, même sans aucun zéro compté.
  assert.equal(verdictDesSoirs(Array.from({ length: 7 }, () => soir(null, true))), 'pas_fait');
  // Sorti (affirmé) et à zéro tous les soirs : ce n'est PAS « pas fait », tout est parti.
  assert.equal(verdictDesSoirs(Array.from({ length: 7 }, () => soir(0, false))), 'presque_toujours_vide');
  // Sorti 5 soirs avec reste, pas sorti les 2 autres : ces 2 soirs ne sont pas des zéros.
  assert.equal(
    verdictDesSoirs([soir(6), soir(0, true), soir(5), soir(8), soir(0, true), soir(7), soir(4)]),
    'reste_chaque_soir',
  );
  // Sorti 2 soirs seulement : trop peu pour juger, même si la fenêtre est pleine.
  assert.equal(
    verdictDesSoirs([soir(6), soir(0, true), soir(0, true), soir(0, true), soir(0, true), soir(0, true), soir(4)]),
    'pas_assez_de_soirs',
  );
});

test('« pas sorti » dans les lignes : le « faux » par défaut de la base n’affirme rien avant que la donnée serve', () => {
  // Avant la donnée : pasSorti = false partout (défaut de la base). Zéro tous les soirs → pas fait.
  const avant = produit('Quiche', 'Salé', [0, 0, 0, 0, 0, 0, 0], SOIRS.slice(1)).map((l) => ({ ...l, pasSorti: false }));
  assert.equal(deciderProduits(avant, SOIRS.slice(1))[0].verdict, 'pas_fait');

  // La donnée sert (un autre produit est coché « pas sorti » chaque soir) : le même zéro,
  // non coché, veut dire « sorti et tout parti ».
  const wrap = produit('Wrap', 'Salé', [0, 0, 0, 0, 0, 0, 0], SOIRS.slice(1)).map((l) => ({ ...l, pasSorti: true }));
  const d = deciderProduits([...avant, ...wrap], SOIRS.slice(1));
  assert.equal(d.find((x) => x.nom === 'Quiche')!.verdict, 'presque_toujours_vide');
  const leWrap = d.find((x) => x.nom === 'Wrap')!;
  assert.equal(leWrap.verdict, 'pas_fait');
  assert.deepEqual(leWrap.soirs.map((s) => s.etat), Array.from({ length: 7 }, () => 'pas_sorti'));
  assert.deepEqual(leWrap.comptes, { sortis: 0, avecReste: 0, aZero: 0, pasSortis: 7 });
  assert.equal(leWrap.resteMoyen, null);
});

test('pas de verdict sous le minimum de soirs comptés', () => {
  assert.equal(MIN_SOIRS_POUR_VERDICT, 5);
  assert.equal(verdictDesSoirs([12, 10, 4, 19].map((n) => soir(n))), 'pas_assez_de_soirs');
  assert.equal(verdictDesSoirs([0, 0, 0, 0].map((n) => soir(n))), 'pas_assez_de_soirs');
  assert.equal(verdictDesSoirs([12, null, 4, null, 9, null, null].map((n) => soir(n))), 'pas_assez_de_soirs');
  assert.equal(verdictDesSoirs([12, 10, 4, 19, 9].map((n) => soir(n))), 'reste_chaque_soir');
  assert.equal(verdictDesSoirs([]), 'pas_assez_de_soirs');
});

test('décisions : une par produit, sur la fenêtre, du plus gros reste cumulé au plus petit', () => {
  const lignes = [
    ...produit('Harcha smida', 'Makla', [12, 10, 4, 19, 9, 10, 8, 4]),
    ...produit('Baguette blanche', 'Pains', [13, 35, 10, 0, 53, 38, 57, 0]),
    ...produit('Quiche', 'Salé', [0, 0, 0, 0, 0, 0, 0, 0]),
    ...produit('Msemen gris', 'Makla', [0, 0, 0, 5, 0, 0, 0, 0]),
  ];
  const { fenetre } = decouperFenetres(soirsComptes(lignes));
  const d = deciderProduits(lignes, fenetre);
  assert.deepEqual(
    d.map((x) => [x.nom, x.verdict, x.resteCumule]),
    [
      ['Baguette blanche', 'irregulier', 193],
      ['Harcha smida', 'reste_chaque_soir', 64],
      ['Msemen gris', 'presque_toujours_vide', 5],
      ['Quiche', 'pas_fait', 0],
    ],
  );
  const harcha = d[1];
  // Le soir du 20 est hors fenêtre : 7 soirs, pas 8.
  assert.deepEqual(harcha.soirs.map((s) => s.quantite), [10, 4, 19, 9, 10, 8, 4]);
  assert.equal(harcha.soirs[0].date, '2026-11-21');
  assert.equal(harcha.resteMoyen, 9);
  assert.deepEqual(harcha.comptes, { sortis: 7, avecReste: 7, aZero: 0, pasSortis: 0 });
});

test('décisions : un soir non compté n’est pas un zéro, ni dans les barres ni dans la moyenne', () => {
  const lignes = [
    ...produit('Pain complet', 'Pains', [6, null, 6, 6, 6, 6, 6], SOIRS.slice(1)),
    ...produit('Baguette blanche', 'Pains', [1, 1, 1, 1, 1, 1, 1], SOIRS.slice(1)),
  ];
  const [pain] = deciderProduits(lignes, SOIRS.slice(1));
  assert.equal(pain.nom, 'Pain complet');
  assert.deepEqual(pain.soirs[1], { date: '2026-11-22', etat: 'non_compte', quantite: null });
  assert.equal(pain.resteMoyen, 6);
  assert.equal(pain.verdict, 'reste_chaque_soir');
});

test('décisions : un produit absent d’un soir de la fenêtre (ajouté en cours de route) → soir non compté', () => {
  const lignes = [
    ...produit('Baguette blanche', 'Pains', [1, 1, 1, 1, 1, 1, 1], SOIRS.slice(1)),
    ...produit('Nouveau pain', 'Pains', [3, 4], SOIRS.slice(6)),
  ];
  const nouveau = deciderProduits(lignes, SOIRS.slice(1)).find((x) => x.nom === 'Nouveau pain')!;
  assert.equal(nouveau.verdict, 'pas_assez_de_soirs');
  assert.deepEqual(nouveau.soirs.map((s) => s.etat), ['non_compte', 'non_compte', 'non_compte', 'non_compte', 'non_compte', 'reste', 'reste']);
});

test('LOI 2 : un produit au poids garde son verdict mais passe après les pièces, jamais additionné', () => {
  const lignes = [
    ...produit('Sellou', 'Pâtisserie', [1500, 1200, 900, 1800, 1500, 1400, 1300], SOIRS.slice(1), 'kg'),
    ...produit('Baguette blanche', 'Pains', [1, 1, 1, 1, 1, 1, 1], SOIRS.slice(1)),
    ...produit('Éclair', 'Pâtisserie', [2, 2, 2, 2, 2, 2, 2], SOIRS.slice(1)),
  ];
  const d = deciderProduits(lignes, SOIRS.slice(1));
  // 9 600 g ne passent pas devant 14 pièces.
  assert.deepEqual(d.map((x) => x.nom), ['Éclair', 'Baguette blanche', 'Sellou']);
  assert.equal(d[2].verdict, 'reste_chaque_soir');
  assert.equal(d[2].unite, 'kg');
  // Le rayon ne compte que des pièces : 2 par soir, pas 2 + 1 500.
  assert.deepEqual(moyenneParSoir(lignes, SOIRS.slice(1), 'Pâtisserie'), { moyenne: 2, soirs: 7 });
  assert.deepEqual(moyenneParSoir(lignes, SOIRS.slice(1), null), { moyenne: 3, soirs: 7 });
});

test('rayon : moyenne par soir COMPTÉ — un soir sans comptage du rayon ne tire pas la moyenne vers zéro', () => {
  const lignes = [
    ...produit('Baguette blanche', 'Pains', [10, null, 30], SOIRS.slice(0, 3)),
    ...produit('Pain français', 'Pains', [0, null, 20], SOIRS.slice(0, 3)),
    ...produit('Croissant', 'Viennoiserie', [4, 4, 4], SOIRS.slice(0, 3)),
  ];
  // (10 + 50) / 2 soirs, pas / 3.
  assert.deepEqual(moyenneParSoir(lignes, SOIRS.slice(0, 3), 'Pains'), { moyenne: 30, soirs: 2 });
  assert.deepEqual(moyenneParSoir(lignes, SOIRS.slice(0, 3), 'Salé'), { moyenne: null, soirs: 0 });
  assert.deepEqual(moyenneParSoir(lignes, [], 'Pains'), { moyenne: null, soirs: 0 });
});

test('rayon : pas de comparaison tant que la fenêtre précédente n’a pas assez de soirs comptés', () => {
  assert.equal(MIN_SOIRS_POUR_COMPARER, 3);
  // 8 soirs : la fenêtre précédente n'en a qu'un → pas de comparaison (cas de l'export réel).
  const huit = produit('Baguette blanche', 'Pains', [13, 35, 10, 0, 53, 38, 57, 0]);
  const r8 = resumerRayon(huit, decouperFenetres(soirsComptes(huit)), 'Pains');
  // Le soir du 28 (zéro compté) est bien un soir : 193 / 7.
  assert.deepEqual(r8, { categorie: 'Pains', moyenne: 28, soirs: 7, moyennePrecedente: null, ecart: null });

  // 10 soirs comptés : 3 dans la fenêtre précédente → comparaison affichée.
  const dates = Array.from({ length: 10 }, (_, i) => decalerJours('2026-11-01', i));
  const dix = produit('Baguette blanche', 'Pains', [10, 20, 30, 40, 40, 40, 40, 40, 40, 40], dates);
  const r10 = resumerRayon(dix, decouperFenetres(soirsComptes(dix)), 'Pains');
  assert.deepEqual(r10, { categorie: 'Pains', moyenne: 40, soirs: 7, moyennePrecedente: 20, ecart: 20 });
  // Rayon sans aucun comptage : rien, pas zéro.
  assert.deepEqual(resumerRayon(dix, decouperFenetres(soirsComptes(dix)), 'Salé'), {
    categorie: 'Salé',
    moyenne: null,
    soirs: 0,
    moyennePrecedente: null,
    ecart: null,
  });
});

test('prévu : demande + commandes ; aucune prévision ≠ « prévu 0 »', () => {
  assert.equal(prevuDuSoir({ quantitePrevue: null, plateauCommandes: null }), null);
  assert.equal(prevuDuSoir({ quantitePrevue: null, plateauCommandes: 0 }), null);
  assert.equal(prevuDuSoir({}), null);
  assert.equal(prevuDuSoir({ quantitePrevue: 0 }), 0);
  assert.equal(prevuDuSoir({ quantitePrevue: 48, plateauCommandes: 16 }), 64);
  assert.equal(prevuDuSoir({ quantitePrevue: null, plateauCommandes: 16 }), 16);
});

test('fiche produit : soir par soir du plus récent au plus ancien, prévu / resté quand il y a une prévision', () => {
  const croissant: ComptageSoir[] = [
    { date: '2026-11-26', produitId: 900, nom: 'Croissant', categorie: 'Viennoiserie', quantiteRestante: 5, quantitePrevue: 72 },
    { date: '2026-11-27', produitId: 900, nom: 'Croissant', categorie: 'Viennoiserie', quantiteRestante: 0, quantitePrevue: 72, plateauCommandes: 10 },
    { date: '2026-11-28', produitId: 900, nom: 'Croissant', categorie: 'Viennoiserie', quantiteRestante: 80, quantitePrevue: 72 },
    // Le soir en cours : prévu, pas encore compté.
    { date: '2026-11-29', produitId: 900, nom: 'Croissant', categorie: 'Viennoiserie', quantiteRestante: null, quantitePrevue: 72 },
    { date: '2026-11-28', produitId: 901, nom: 'Baguette blanche', categorie: 'Pains', quantiteRestante: 9 },
  ];
  const h = historiqueDuProduit(croissant, 900, ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
  assert.deepEqual(h, [
    // Plus de reste que de prévu (saisie douteuse) : jamais un « parti » négatif.
    { date: '2026-11-28', etat: 'reste', quantiteRestante: 80, prevu: 72, partis: 0 },
    { date: '2026-11-27', etat: 'zero', quantiteRestante: 0, prevu: 82, partis: 82 },
    { date: '2026-11-26', etat: 'reste', quantiteRestante: 5, prevu: 72, partis: 67 },
    // Soir compté pour d'autres produits, pas pour celui-ci : une ligne sans chiffre.
    { date: '2026-11-25', etat: 'non_compte', quantiteRestante: null, prevu: null, partis: null },
  ]);
  // Sans prévision : le reste seul, rien d'inventé.
  assert.deepEqual(historiqueDuProduit(croissant, 901, ['2026-11-28']), [
    { date: '2026-11-28', etat: 'reste', quantiteRestante: 9, prevu: null, partis: null },
  ]);
});
