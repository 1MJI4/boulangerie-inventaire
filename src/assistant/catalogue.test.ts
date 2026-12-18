// node --test src/assistant/catalogue.test.ts
//
// Recherche au catalogue offerte à l'IA (assistant du manager, 12/12/2026), sur
// le VRAI catalogue (data/) : aucune clé devinée, aucun prix écrit en dur (LOI 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../catalogue/catalogue.ts';
import { GOUTS_SUR_COMMANDE } from '../catalogue/goutsSurCommande.ts';
import { RACCOURCIS_GATEAUX } from '../catalogue/raccourcisGateaux.ts';
import { CORRESPONDANCES_COMPTOIR } from '../catalogue/correspondancesComptoir.ts';
import { resultatRecherche } from './outils.ts';
import {
  RESULTATS_MAX_RECHERCHE,
  chercherAuCatalogue,
  clesHorsCommande,
  lectureDepuisRayons,
  produitDeLaLecture,
} from './catalogue.ts';

const charge = chargerCatalogueDepuisDossier();
const api = creerApiCatalogue(charge.catalogue);
const AUJOURDHUI = '2026-12-12';
const rayons = api.listerParCategorie(AUJOURDHUI);
const lecture = lectureDepuisRayons(AUJOURDHUI, rayons, GOUTS_SUR_COMMANDE);

test('le catalogue se charge (pré-requis de ce fichier)', () => {
  assert.equal(charge.ok, true);
  assert.ok(lecture.produits.length > 100);
  assert.equal(lecture.date, AUJOURDHUI);
});

test('« croissant » trouve Croissant en tête', () => {
  const r = chercherAuCatalogue(lecture, 'croissant');
  assert.equal(r[0]?.libelle, 'Croissant');
});

test('« CROISSANTS » (majuscules, pluriel) trouve aussi Croissant en tête', () => {
  const r = chercherAuCatalogue(lecture, 'CROISSANTS');
  assert.equal(r[0]?.libelle, 'Croissant');
});

test('accents et ponctuation ignorés : « gâteau » et « gateau, » donnent les mêmes résultats', () => {
  const a = chercherAuCatalogue(lecture, 'gâteau').map((p) => p.cle);
  const b = chercherAuCatalogue(lecture, 'gateau,').map((p) => p.cle);
  assert.ok(a.length > 0);
  assert.deepEqual(a, b);
});

test('tous les mots présents passent avant un seul mot trouvé', () => {
  const r = chercherAuCatalogue(lecture, 'pain chocolat');
  assert.ok(r.length > 0);
  const premier = r[0].libelle.toLowerCase();
  assert.ok(premier.includes('pain') && premier.includes('chocolat'), r[0].libelle);
});

test('« bûche framboise » trouve une bûche : le goût est dans sa liste fermée', () => {
  const r = chercherAuCatalogue(lecture, 'bûche framboise');
  assert.ok(r[0]?.libelle.startsWith('Bûche'), r[0]?.libelle);
  assert.ok(r[0].choix?.valeurs?.includes('Framboise'));
});

test('« layer » trouve le Layer Cake : minimum 20, un goût à choisir', () => {
  const layer = chercherAuCatalogue(lecture, 'layer').find((p) => p.libelle === 'Layer Cake');
  assert.ok(layer);
  assert.equal(layer.minimum, 20);
  assert.equal(layer.choix?.objet, 'gout');
  assert.equal(layer.regime, 'C');
  assert.equal(layer.prixEstPlancher, true);
});

test('un burger demande une viande, parmi trois', () => {
  const burger = chercherAuCatalogue(lecture, 'burger').find((p) => p.choix?.objet === 'viande');
  assert.ok(burger);
  assert.equal(burger.choix?.valeurs?.length, 3);
});

test('le Beignet demande une sorte, liste fermée', () => {
  const beignet = chercherAuCatalogue(lecture, 'beignet').find((p) => p.cle === 'viennoiserie/beignet');
  assert.ok(beignet);
  assert.equal(beignet.choix?.objet, 'sorte');
  assert.ok((beignet.choix?.valeurs?.length ?? 0) >= 2);
});

test('la Crème fraîche sur commande porte son goût par défaut', () => {
  const p = produitDeLaLecture(lecture, 'gateaux-sur-commande/creme-fraiche');
  assert.ok(p);
  assert.equal(p.choix?.parDefaut, 'Vanille');
});

test('un produit au kilo a unite === « kg »', () => {
  const kg = lecture.produits.filter((p) => p.unite === 'kg');
  assert.ok(kg.length > 0);
  const premier = chercherAuCatalogue(lecture, kg[0].libelle)[0];
  assert.equal(premier.unite, 'kg');
});

test('recherche vide ou d’une lettre → aucun résultat', () => {
  assert.deepEqual(chercherAuCatalogue(lecture, ''), []);
  assert.deepEqual(chercherAuCatalogue(lecture, '   '), []);
  assert.deepEqual(chercherAuCatalogue(lecture, 'c'), []);
  assert.deepEqual(chercherAuCatalogue(lecture, ' é '), []);
});

test(`jamais plus de ${RESULTATS_MAX_RECHERCHE} résultats`, () => {
  for (const q of ['gateau', 'chocolat', 'mini', 'pain', 'p6']) {
    assert.ok(chercherAuCatalogue(lecture, q).length <= RESULTATS_MAX_RECHERCHE, q);
  }
  assert.equal(RESULTATS_MAX_RECHERCHE, 12);
});

test('aucune clé en double, ni dans la lecture ni dans les résultats (LOI 4)', () => {
  const cles = lecture.produits.map((p) => p.cle);
  assert.equal(new Set(cles).size, cles.length);
  const r = chercherAuCatalogue(lecture, 'croissant').map((p) => p.cle);
  assert.equal(new Set(r).size, r.length);
  // Un rayon passé deux fois (favori listé deux fois par erreur) ne double rien.
  const double = lectureDepuisRayons(AUJOURDHUI, [...rayons, ...rayons], GOUTS_SUR_COMMANDE);
  assert.equal(double.produits.length, lecture.produits.length);
});

test('aucun produit de la famille « supplement », aucun produit retiré', () => {
  const supplements = rayons.flatMap((r) => r.produits).filter((p) => p.produit.famille === 'supplement');
  assert.ok(supplements.length > 0, 'le catalogue a des suppléments (pré-requis)');
  for (const s of supplements) assert.equal(produitDeLaLecture(lecture, s.produit.id), null);

  const premier = rayons[0].produits[0];
  const avecRetire = [{ categorie: rayons[0].categorie, produits: [{ ...premier, produit: { ...premier.produit, retire: true } }] }];
  assert.equal(lectureDepuisRayons(AUJOURDHUI, avecRetire, GOUTS_SUR_COMMANDE).produits.length, 0);
});

test('prixCentimes égal à celui de getPrix pour la même clé et la même date', () => {
  for (const p of lecture.produits) {
    const prix = api.getPrix(p.cle, AUJOURDHUI);
    assert.ok(prix.ok, p.cle);
    assert.equal(p.prixCentimes, prix.donnees.prixCentimes, p.cle);
    assert.equal(p.basePrix, prix.donnees.basePrix, p.cle);
  }
});

test('produitDeLaLecture : clé inconnue → null', () => {
  assert.equal(produitDeLaLecture(lecture, 'viennoiserie/inexistant'), null);
  assert.equal(produitDeLaLecture(lecture, lecture.produits[0].cle)?.cle, lecture.produits[0].cle);
});

// --- Tuiles du comptoir (R71) : la recherche les connaît comme des DONNÉES ---------------------------
const lectureTuiles = lectureDepuisRayons(AUJOURDHUI, rayons, GOUTS_SUR_COMMANDE, RACCOURCIS_GATEAUX);
const BAVAROIS = 'gateaux-sur-commande/bavarois';

test('« matadi chocolat 10p » : le Bavarois sur commande en tête, avec le goût à poser', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'matadi chocolat 10p');
  assert.equal(r[0]?.cle, BAVAROIS);
  const t = r[0].raccourcis ?? [];
  assert.deepEqual(t.map((x) => x.libelle), ['Matadi chocolat']);
  assert.equal(t[0].gout, 'Matadi chocolat');
  const texte = resultatRecherche(r);
  assert.ok(texte.includes(BAVAROIS) && texte.includes('Matadi chocolat') && texte.includes('quantite'), texte);
});

test('« matadi chocolat » seul : même résultat, avant les tailles du comptoir', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'matadi chocolat');
  assert.equal(r[0]?.cle, BAVAROIS);
});

test('sans les tuiles, le Bavarois est quand même trouvé par ses goûts connus (goutsEnTete)', () => {
  // « fraisier » et non « matadi chocolat » : depuis le tarif du 12/12/2026 (Matadi chocolat
  // individuel), douze produits portent « matadi chocolat » et remplissent la liste sans les tuiles.
  const r = chercherAuCatalogue(lecture, 'fraisier');
  assert.ok(r.some((p) => p.cle === BAVAROIS), r.map((p) => p.cle).join(' '));
});

test('« fraisier 10p » : le Bavarois sur commande, goût Fraisier', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'fraisier 10p');
  assert.equal(r[0]?.cle, BAVAROIS);
  assert.equal(r[0].raccourcis?.[0]?.gout, 'Fraisier');
});

test('une bûche : la tuile donne le goût et une clé par taille', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'bûche framboise');
  const tuile = r[0]?.raccourcis?.[0];
  assert.equal(tuile?.libelle, 'Bûche framboise');
  assert.equal(tuile?.gout, 'Framboise');
  const cles = tuile?.tailles?.map((t) => t.cle) ?? [];
  assert.ok(cles.includes('special-fin-dannee/buches-6p') && cles.includes('special-fin-dannee/buchette'));
  const texte = resultatRecherche(r);
  assert.ok(texte.includes('special-fin-dannee/buches-6p') && texte.includes('Framboise'), texte);
});

test('un produit sans tuile ne porte pas de champ raccourcis', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'croissant');
  assert.equal(r[0]?.raccourcis, undefined);
});

test('tailles écrites de toutes façons : même résultat que sans taille', () => {
  const sans = chercherAuCatalogue(lectureTuiles, 'matadi chocolat').map((p) => p.cle).join();
  for (const taille of ['6p', '6 p', '6P', '6 pers', '6 pers.', '6 personnes', '6 parts', '10p', '10 p']) {
    const r = chercherAuCatalogue(lectureTuiles, `matadi chocolat ${taille}`);
    assert.equal(r[0]?.cle, BAVAROIS, taille);
    assert.equal(r[0].raccourcis?.[0]?.libelle, 'Matadi chocolat', taille);
  }
  assert.equal(sans.split(',')[0], BAVAROIS);
});

test('un produit du comptoir dont le libellé porte la taille sort encore pour elle', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'bavarois 6 p');
  assert.ok(r.some((p) => p.libelle === 'Bavarois' && p.sousCategorie === '6P'), r.map((p) => p.cle).join(' '));
});

test('« matadi » seul : le Bavarois (tuile) avant le comptoir et les bûches', () => {
  assert.equal(chercherAuCatalogue(lectureTuiles, 'matadi')[0]?.cle, BAVAROIS);
});

test('« bûche matadi » nomme la famille : la bûche passe avant', () => {
  assert.ok(chercherAuCatalogue(lectureTuiles, 'bûche matadi')[0]?.cle.startsWith('special-fin-dannee/'));
  assert.ok(chercherAuCatalogue(lectureTuiles, 'buchette matadi')[0]?.cle.startsWith('special-fin-dannee/'));
});

test('« fraisier individuel » : rien d\'individuel ne répond, on ne pousse pas un produit sans rapport', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'fraisier individuel');
  assert.equal(r[0]?.cle, BAVAROIS);
  assert.ok(!r.slice(0, 3).some((p) => p.rayon === 'Individuelle'));
});

test('« matadi individuel » : le Matadi chocolat du rayon Individuelle (tarif du 12/12/2026) en tête', () => {
  for (const q of ['matadi individuel', 'matadi chocolat individuel']) {
    const m = chercherAuCatalogue(lectureTuiles, q);
    assert.equal(m[0]?.cle, 'individuelle/matadi-chocolat', q);
    assert.equal(m[1]?.cle, BAVAROIS, q);
  }
});

test('« forêt noire individuelle » : le produit du rayon Individuelle en tête', () => {
  for (const q of ['foret noire individuelle', 'foret noire indiv.', 'forêt noire individuel']) {
    const r = chercherAuCatalogue(lectureTuiles, q);
    assert.equal(r[0]?.cle, 'individuelle/foret-noire', q);
  }
});

test('« bûche framboise individuelle » : la Bûchette, goût Framboise', () => {
  const r = chercherAuCatalogue(lectureTuiles, 'buche framboise individuelle');
  assert.equal(r[0]?.cle, 'special-fin-dannee/buchette');
  assert.equal(r[0].raccourcis?.[0]?.gout, 'Framboise');
});

test('recettes d’entremet du manager : « saint michel » trouve l’Entremet sur commande', () => {
  const avec = lectureDepuisRayons(AUJOURDHUI, rayons, GOUTS_SUR_COMMANDE, RACCOURCIS_GATEAUX, ['Saint-Michel', 'Javanais']);
  const entremet = chercherAuCatalogue(avec, 'saint michel').find((p) => p.cle === 'gateaux-sur-commande/entremet');
  assert.ok(entremet);
  assert.deepEqual(entremet.choix?.goutsConnus, ['Saint-Michel', 'Javanais']);
  // Sans la liste, la recherche ne le trouve pas par sa recette.
  assert.equal(chercherAuCatalogue(lectureTuiles, 'saint michel').some((p) => p.cle === 'gateaux-sur-commande/entremet'), false);
});

test('R60 : un gâteau de la vitrine retiré des correspondances (au-dessus de 8 parts) n’est jamais proposé par l’assistant', () => {
  const masquees = clesHorsCommande(CORRESPONDANCES_COMPTOIR);
  assert.ok(masquees.size > 0, 'au moins une correspondance retirée (pré-requis)');
  for (const cle of masquees) assert.notEqual(produitDeLaLecture(lecture, cle), null, `${cle} est au tarif (pré-requis)`);
  const sans = lectureDepuisRayons(AUJOURDHUI, rayons, GOUTS_SUR_COMMANDE, RACCOURCIS_GATEAUX, [], masquees);
  for (const cle of masquees) assert.equal(produitDeLaLecture(sans, cle), null);
  assert.equal(sans.produits.length, lectureTuiles.produits.length - masquees.size);
});

test('étape 4 : sans gâteaux réglables ni produits ajoutés, rien n’est marqué ; avec, la case à seuil de la Crème fraîche est une taille', async () => {
  const { TAILLES_INTERDITES } = await import('../domaine/constantes.ts');
  const { etatsDOrigine, gateauxReglables } = await import('../domaine/taillesReglables.ts');
  for (const p of lecture.produits) {
    assert.equal(p.ajoute, false, p.cle);
    assert.deepEqual(p.taillesReglables, [], p.cle);
  }
  const avec = lectureDepuisRayons(
    AUJOURDHUI, rayons, GOUTS_SUR_COMMANDE, [], [], clesHorsCommande(CORRESPONDANCES_COMPTOIR),
    new Set(['gateaux-sur-commande/creme-fraiche']),
    gateauxReglables(CORRESPONDANCES_COMPTOIR, TAILLES_INTERDITES, etatsDOrigine(TAILLES_INTERDITES)),
  );
  const creme = produitDeLaLecture(avec, 'gateaux-sur-commande/creme-fraiche')!;
  assert.equal(creme.ajoute, true);
  assert.ok(creme.taillesReglables.some((t) => t.cle === creme.cle && t.fermee), 'la case à seuil porte la clé du produit, fermée à l’origine');
  assert.ok(avec.produits.every((p) => p.taillesReglables.every((t) => t.parts > 0)));
});
