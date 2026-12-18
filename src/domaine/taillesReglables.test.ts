// node --test src/domaine/taillesReglables.test.ts
//
// R87 (propriétaire, 18/12/2026) : le manager ouvre ou ferme une taille de gâteau.
// Données réelles : CORRESPONDANCES_COMPTOIR et TAILLES_INTERDITES.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CORRESPONDANCES_COMPTOIR as C } from '../catalogue/correspondancesComptoir.ts';
import { TAILLES_INTERDITES as T } from './constantes.ts';
import { tailleGrisee, validerTailleAutorisee } from './taillesInterdites.ts';
import {
  etatsDOrigine,
  gateauxReglables,
  tableTaillesInterdites,
  validerChangementTaille,
  type EtatTaille,
} from './taillesReglables.ts';

const F4 = 'gateaux-et-tartes/fraisier/4p';
const F6 = 'gateaux-et-tartes/fraisier/6p';
const F8 = 'gateaux-et-tartes/fraisier/8p';
const CREME = 'gateaux-sur-commande/creme-fraiche';
const BAV = 'gateaux-sur-commande/bavarois';

const origine = etatsDOrigine(T);
/** États d'origine avec quelques changements du manager par-dessus. */
const avec = (...changes: EtatTaille[]): EtatTaille[] => [...origine, ...changes];
const ferme = (cle: string): EtatTaille => ({ cle, partsMin: null, fermee: true });
const ouvre = (cle: string): EtatTaille => ({ cle, partsMin: null, fermee: false });
const table = (etats: readonly EtatTaille[]) => tableTaillesInterdites(etats, T, C);

// --- la table --------------------------------------------------------------

test('les états d’origine redonnent exactement TAILLES_INTERDITES, ordre compris', () => {
  assert.deepEqual(table(origine), T);
});

test('journal vide : la liste d’origine s’applique (on refuse, jamais « tout ouvert »)', () => {
  assert.deepEqual(table([]), T);
  const g = gateauxReglables(C, T, []);
  const fraisier = g.find((x) => x.gout === 'Fraisier');
  assert.equal(fraisier?.tailles.find((t) => t.parts === 4)?.fermee, true);
});

test('Fraisier 4P rouvert : son entrée disparaît de la table, les deux autres restent', () => {
  const t = table(avec(ouvre(F4)));
  assert.equal(t.some((e) => e.produit === F4), false);
  assert.deepEqual(t.map((e) => e.produit), [T[0]!.produit, CREME]);
});

test('Fraisier 6P fermé (4P fermé d’origine) : remplacement vers 8P seulement', () => {
  const e = table(avec(ferme(F6))).find((x) => x.produit === F6);
  assert.deepEqual(e, { produit: F6, remplacements: [{ produitId: F8, action: 'passer' }], grisee: true });
});

test('Fraisier 6P fermé et 4P rouvert : au-dessus (8P) d’abord, puis en dessous (4P)', () => {
  const e = table(avec(ouvre(F4), ferme(F6))).find((x) => x.produit === F6);
  assert.deepEqual(e?.remplacements.map((r) => r.produitId), [F8, F4]);
  assert.ok(e?.remplacements.every((r) => r.action === 'passer'));
});

test('une taille fermée par le manager refuse la commande et propose la voisine ouverte', () => {
  const t = table(avec(ferme(F6)));
  assert.equal(tailleGrisee(BAV, 6, 'Fraisier', t, C), true);
  assert.equal(tailleGrisee(BAV, 8, 'Fraisier', t, C), false);
});

test('Crème fraîche : seuil levé → plus d’entrée à seuil, 4 parts acceptées', () => {
  const t = table(avec({ cle: CREME, partsMin: 6, fermee: false }));
  assert.equal(t.some((e) => e.produit === CREME), false);
  assert.equal(tailleGrisee(CREME, 4, null, t, C), false);
});

test('Crème fraîche : seuil gardé (état d’origine) : l’entrée à seuil 6 reste dans la table', () => {
  assert.equal(table(origine).find((e) => e.produit === CREME)?.partsMin, 6);
});

// --- les gâteaux réglables -------------------------------------------------

test('gateauxReglables : ni Bavarois 10P, ni croûte, ni bûche ; Fraisier a 4 (fermée), 6, 8', () => {
  const g = gateauxReglables(C, T, origine);
  const cles = g.flatMap((x) => x.tailles.map((t) => t.cle));
  assert.equal(cles.includes('gateaux-et-tartes/bavarois/10p'), false);
  assert.equal(cles.some((c) => /croute|croûte|buche|bûche/i.test(c)), false);
  const fraisier = g.find((x) => x.surCommande === BAV && x.gout === 'Fraisier');
  assert.deepEqual(fraisier?.tailles.map((t) => [t.parts, t.fermee]), [[4, true], [6, false], [8, false]]);
});

test('gateauxReglables : la Crème fraîche a 6, 8 et la case « 4 » à seuil, fermée', () => {
  const creme = gateauxReglables(C, T, origine).find((x) => x.surCommande === CREME);
  assert.deepEqual(
    creme?.tailles.map((t) => [t.parts, t.partsMin, t.fermee]),
    [[4, 6, true], [6, null, false], [8, null, false]],
  );
});

test('gateauxReglables : Matadi chocolat 4P est fermé (R65 d’origine) sans être grisé', () => {
  const matadi = gateauxReglables(C, T, origine).find((x) => x.gout === 'Matadi chocolat');
  assert.equal(matadi?.tailles.find((t) => t.parts === 4)?.fermee, true);
});

// --- la décision du manager ------------------------------------------------

const reglables = gateauxReglables(C, T, origine);
const libelle = (c: string) => `Libellé ${c}`;
const demande = (cle: string, fermer: boolean, par = 'Sofia') => validerChangementTaille({ cle, fermer, par }, reglables, libelle);

test('changement sans prénom → ERR_CHAMP_OBLIGATOIRE sur `par`', () => {
  const r = demande(F6, true, '   ');
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
  assert.equal(r.champ, 'par');
});

test('Bavarois 10P : pas réglable, tailles possibles rendues', () => {
  const r = demande('gateaux-et-tartes/bavarois/10p', true);
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_TAILLE_NON_REGLABLE');
  assert.deepEqual(r.valeurProposee, ['4P', '6P', '8P']);
  assert.match(r.message, /4P · 6P · 8P/);
});

test('clé inconnue : pas réglable, sans tailles proposées', () => {
  const r = demande('gateaux-et-tartes/croute-citron/6p', true);
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_TAILLE_NON_REGLABLE');
  assert.equal(r.valeurProposee, undefined);
});

test('fermer Fraisier 4P déjà fermé → ERR_TAILLE_DEJA_DANS_CET_ETAT, rouvrir une taille ouverte aussi', () => {
  const a = demande(F4, true);
  assert.ok(!a.ok);
  assert.equal(a.code, 'ERR_TAILLE_DEJA_DANS_CET_ETAT');
  assert.match(a.message, /déjà fermée/);
  const b = demande(F6, false);
  assert.ok(!b.ok);
  assert.equal(b.code, 'ERR_TAILLE_DEJA_DANS_CET_ETAT');
  assert.match(b.message, /déjà ouverte/);
});

test('fermer 8P quand 4P et 6P sont fermées → ERR_DERNIERE_TAILLE_OUVERTE', () => {
  const g = gateauxReglables(C, T, avec(ferme(F6)));
  const r = validerChangementTaille({ cle: F8, fermer: true, par: 'Sofia' }, g, libelle);
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_DERNIERE_TAILLE_OUVERTE');
});

test('Crème fraîche : la case à seuil ne compte pas comme une taille', () => {
  const g = gateauxReglables(C, T, avec(ouvre(CREME), ferme('gateaux-et-tartes/creme-fraiche/6p')));
  const r = validerChangementTaille({ cle: 'gateaux-et-tartes/creme-fraiche/8p', fermer: true, par: 'Sofia' }, g, libelle);
  // 4 (seuil) est ouverte, mais le gâteau n'a plus aucune vraie taille ouverte après 8P.
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_DERNIERE_TAILLE_OUVERTE');
});

test('fermer 6P quand 8P reste ouverte : accepté, signé, avec le seuil null', () => {
  const r = demande(F6, true, ' Sofia ');
  assert.ok(r.ok);
  assert.deepEqual(r.donnees, { cle: F6, partsMin: null, fermer: true, par: 'Sofia' });
});

test('rouvrir la case à seuil de la Crème fraîche : accepté, le seuil est rendu', () => {
  const r = demande(CREME, false);
  assert.ok(r.ok);
  assert.deepEqual(r.donnees, { cle: CREME, partsMin: 6, fermer: false, par: 'Sofia' });
});

test('le libellé du tarif est repris à la lettre quand l’appelant le donne', () => {
  const r = validerChangementTaille({ cle: F4, fermer: true, par: 'Sofia' }, reglables, (c) => (c === F4 ? 'Fraisier, 4P' : c));
  assert.ok(!r.ok);
  assert.match(r.message, /Fraisier, 4P est déjà fermée/);
});

test('ce que la règle n’interdit pas : rouvrir Fraisier 4P puis commander 1 Fraisier 4P', () => {
  const t = table(avec(ouvre(F4)));
  const fiche = { produit: { id: F4 }, prix: {} } as never;
  assert.ok(validerTailleAutorisee(fiche, 1, t, () => null).ok);
});

test('seuil rouvert puis refermé : l’entrée d’origine revient à l’identique', () => {
  const rouvert = { cle: CREME, partsMin: 6, fermee: false };
  const referme = { cle: CREME, partsMin: 6, fermee: true };
  assert.deepEqual(table(avec(rouvert, referme)), T);
  // Le seuil vient toujours de l'origine, quel que soit le `partsMin` de l'état.
  assert.deepEqual(table(avec({ cle: CREME, partsMin: null, fermee: true })), T);
  assert.deepEqual(table(avec({ cle: CREME, partsMin: 9, fermee: true })), T);
  assert.equal(gateauxReglables(C, T, avec({ cle: CREME, partsMin: 9, fermee: true })).find((x) => x.surCommande === CREME)?.tailles[0]?.partsMin, 6);
});

test('un état à seuil ne ferme pas une clé du comptoir par erreur', () => {
  assert.deepEqual(table(avec({ cle: CREME, partsMin: null, fermee: true })).map((e) => e.produit), T.map((e) => e.produit));
});

// --- une sortie ne mène jamais à une taille fermée (relecture finale) --------

const M4 = 'gateaux-et-tartes/matadi-chocolat/4p';
const M6 = 'gateaux-et-tartes/matadi-chocolat/6p';
const MOUSSE4 = 'gateaux-et-tartes/mousse-chocolat/4p';
const sorties = (t: readonly { produit: string; remplacements: readonly { produitId: string; action: string }[] }[], cle: string) =>
  t.find((e) => e.produit === cle)?.remplacements.map((r) => r.produitId);

test('Fraisier 6P fermé : Fraisier 4P (fermé d’origine) propose 8P et plus 6P', () => {
  const t = table(avec(ferme(F6)));
  assert.deepEqual(sorties(t, F4), [F8]);
  assert.ok(t.find((e) => e.produit === F4)?.remplacements.every((r) => r.action === 'passer'));
  assert.equal(t.find((e) => e.produit === F4)?.grisee, true);
});

test('Matadi 6P fermé : Matadi 4P ne propose plus 6P mais garde Mousse chocolat 4P (« prendre »)', () => {
  const t = table(avec(ferme(M6)));
  assert.deepEqual(t.find((e) => e.produit === M4)?.remplacements, [{ produitId: MOUSSE4, action: 'prendre' }]);
});

test('Mousse chocolat 4P fermée : Matadi 4P garde Matadi 6P seulement', () => {
  const t = table(avec(ferme(MOUSSE4)));
  assert.deepEqual(t.find((e) => e.produit === M4)?.remplacements, [{ produitId: M6, action: 'passer' }]);
});

test('aucune sortie ne vise jamais une taille fermée (plusieurs combinaisons)', () => {
  const combinaisons: EtatTaille[][] = [
    [ferme(F6)],
    [ferme(F6), ferme(F8)],
    [ferme(M6)],
    [ferme(MOUSSE4)],
    [ferme(M6), ferme(MOUSSE4)],
    [ouvre(F4), ferme(F6)],
    [ferme(F6), ferme(M6), ferme(MOUSSE4)],
  ];
  for (const c of combinaisons) {
    const t = table(avec(...c));
    const fermees = new Set(t.map((e) => e.produit));
    for (const e of t) for (const r of e.remplacements) assert.equal(fermees.has(r.produitId), false, `${e.produit} → ${r.produitId}`);
  }
});

test('rien d’autre de fermé : la table reste strictement TAILLES_INTERDITES (remplacements, ordre, actions, grisee)', () => {
  assert.deepEqual(table(avec(ferme(F4), ferme(M4), ferme(CREME))), T);
});
