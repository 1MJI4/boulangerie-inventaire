// node --test src/components/reglages/formulaireAjout.test.ts
// Logique pure du formulaire « Produits » des réglages (aucun prix réel : valeurs de test nommées).
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { signaler } from '../../domaine/messages.ts';
import { lirePatch, lirePost } from '../../app/api/catalogue/produits/corps.ts';
import { formaterEuros, lireMontant } from '../../domaine/argent.ts';
import { RAYON_GATEAUX_COMPTOIR, RAYON_GATEAUX_SUR_COMMANDE } from '../../catalogue/produitsAjoutes.ts';
import type { LignePrixTarif, ProduitAjouteVue } from '../../catalogue/produitsAjoutesBase.ts';
import type { GateauReglableVue, TailleReglableVue } from '../../catalogue/taillesBase.ts';
import { TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE } from '../../domaine/ajoutProduit.ts';
import {
  appliquerProposition,
  basculerTaille,
  corpsGateau,
  corpsSimple,
  fixerParPersonne,
  fixerPrixTaille,
  formulaireGateauVide,
  formulaireSimpleVide,
  libelleSortie,
  lignesRecapGateau,
  lignesRecapSimple,
  retrouverDoublon,
  derniereTailleActive,
  corpsPrix,
  corpsBasculerProduit,
  corpsAjouterTaille,
  sortieDoublon,
  actionsLigne,
  actionsProduit,
  corpsRenommer,
  corpsBasculerTaille,
  corpsParPersonne,
  manquantsSimple,
  manquantsGateau,
  taillesOffertes,
  consigneTailleTropGrande,
  minimumPropose,
  minimumProposeAuGateau,
  avisMinimumRetire,
  refusPrenomVide,
  filtrerPrixTarif,
  filtrerGateaux,
  texteCaseTaille,
  texteSansPrixDuTarif,
  questionTaille,
  questionAction,
  noteTailleChangee,
  TEXTE_EFFET_TAILLE,
  TEXTE_PRIX_A_CONFIRMER,
  verdictTaille,
  refusProduitIntrouvable,
  refusFicheIllisible,
  prixPretAEnregistrer,
  prixNormalise,
  TEXTE_PRIX_NON_CONFIRME,
  refusProduitAjouteIntrouvable,
  TEXTE_NOM_A_CONFIRMER,
  verdictActionProduit,
  libelleDuPrix,
  quandProchainPrix,
} from './formulaireAjout.ts';

const PAR = 'Nadia';
const STANDARD = [4, 6, 8, 10, 15, 20];
const PRIX_A = '27';
const PRIX_B = '1,60';
const PRIX_C = '3,5';
/** Prix tapé → affichage attendu, par le même formateur que l'écran (aucun montant écrit en dur). */
const euros = (t: string): string => {
  const r = lireMontant(t);
  if (!r.ok) throw new Error('prix de test illisible');
  return formaterEuros(r.donnees);
};

test('corps d’un produit simple : prix tel que tapé, rayon et grille repris', () => {
  const f = { ...formulaireSimpleVide(), nom: 'Test pain', rayon: 'Rayon test', prix: PRIX_B, enGrille: true };
  assert.deepEqual(corpsSimple(f, PAR), { type: 'simple', nom: 'Test pain', rayon: 'Rayon test', prix: PRIX_B, enGrille: true, par: PAR });
});

test('prix vide : reste une chaîne vide, ni « 0 » ni « NaN »', () => {
  const s = corpsSimple({ ...formulaireSimpleVide(), nom: 'x', rayon: 'r' }, PAR);
  assert.equal(s.prix, '');
  const g = corpsGateau(basculerTaille({ ...formulaireGateauVide(), nom: 'x' }, 6, STANDARD), PAR);
  assert.equal(g.tailles[0].prix, '');
  assert.equal(g.parPersonne, null);
  assert.ok(!JSON.stringify(g).includes('NaN'));
});

test('corps d’un gâteau 6 et 8, sans prix par personne : tailles triées, parPersonne null', () => {
  let f = { ...formulaireGateauVide(), nom: 'Test gâteau' };
  f = basculerTaille(f, 8, STANDARD);
  f = basculerTaille(f, 6, STANDARD);
  f = fixerPrixTaille(f, 6, PRIX_A);
  f = fixerPrixTaille(f, 8, PRIX_B);
  assert.deepEqual(corpsGateau(f, PAR), {
    type: 'gateau',
    nom: 'Test gâteau',
    tailles: [{ parts: 6, prix: PRIX_A }, { parts: 8, prix: PRIX_B }],
    parPersonne: null,
    par: PAR,
  });
});

test('corps avec prix par personne et minimum', () => {
  let f = { ...formulaireGateauVide(), nom: 'G' };
  f = basculerTaille(f, 6, STANDARD);
  f = fixerPrixTaille(f, 6, PRIX_A);
  f = { ...fixerParPersonne(f, true), prixPar: PRIX_C, minimum: '12' };
  assert.deepEqual(corpsGateau(f, PAR).parPersonne, { prix: PRIX_C, minimum: '12' });
  assert.deepEqual(corpsGateau({ ...f, minimum: '' }, PAR).parPersonne, { prix: PRIX_C, minimum: null });
});

test('prix par personne actif : les tailles au-dessus de la limite ne sont pas offertes', () => {
  assert.deepEqual(taillesOffertes(STANDARD, false), STANDARD);
  const offertes = taillesOffertes(STANDARD, true);
  assert.ok(offertes.length > 0);
  assert.ok(offertes.every((t) => t <= TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE));
  assert.deepEqual(offertes, STANDARD.filter((t) => t <= TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE));
});

test('basculer une taille non offerte ne change rien ; activer le par personne décoche les trop grandes', () => {
  let f = { ...formulaireGateauVide(), nom: 'G' };
  f = basculerTaille(f, 6, STANDARD);
  f = basculerTaille(f, 15, STANDARD);
  f = fixerPrixTaille(f, 15, PRIX_B);
  const actif = fixerParPersonne(f, true);
  assert.deepEqual(actif.tailles.map((t) => t.parts), [6]);
  assert.equal(basculerTaille(actif, 15, STANDARD).tailles.length, 1);
  // Décocher puis recocher : une taille cochée se retire.
  assert.deepEqual(basculerTaille(f, 6, STANDARD).tailles.map((t) => t.parts), [15]);
});

test('proposition « passer à N » : la taille refusée est remplacée en gardant son prix', () => {
  let f = { ...formulaireGateauVide(), nom: 'G', tailles: [{ parts: 7, prix: PRIX_A }] };
  const r = appliquerProposition(f, 'ERR_TAILLE_AJOUT_NON_STANDARD', 8, STANDARD);
  assert.deepEqual(r?.tailles, [{ parts: 8, prix: PRIX_A }]);
  f = { ...f, tailles: [{ parts: 6, prix: PRIX_B }, { parts: 10, prix: PRIX_A }] };
  const t = appliquerProposition(f, 'ERR_TAILLE_FIXE_TROP_GRANDE', 10, STANDARD);
  assert.deepEqual(t?.tailles, [{ parts: 6, prix: PRIX_B }]);
  assert.equal(appliquerProposition(f, 'ERR_PRIX_INVALIDE', 1, STANDARD), null);
});

test('libellé de sortie : celui du catalogue des messages', () => {
  const trop = signaler('ERR_TAILLE_FIXE_TROP_GRANDE', { parts: 10, maximum: TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE }, { champ: 'tailles', valeurProposee: 10 });
  assert.equal(libelleSortie(trop), 'Retirer la taille de 10 parts');
  const std = signaler('ERR_TAILLE_AJOUT_NON_STANDARD', { parts: 7, inferieure: 6, superieure: 8 }, { champ: 'tailles', valeurProposee: 8 });
  assert.equal(libelleSortie(std), 'Passer à 8 parts');
  const archive = signaler('ERR_PRODUIT_DEJA_AU_TARIF', { nom: 'x', archive: true }, { champ: 'nom', valeurProposee: { action: 'remettre', rayon: 'r', nom: 'x', sousCategorie: null } });
  assert.equal(libelleSortie(archive), 'Le remettre en vente');
  const actif = signaler('ERR_PRODUIT_DEJA_AU_TARIF', { nom: 'x', archive: false }, { champ: 'nom', valeurProposee: { action: 'voir', rayon: 'r', nom: 'x', sousCategorie: null } });
  assert.equal(libelleSortie(actif), 'Voir ce produit');
  assert.equal(libelleSortie(signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prixCentimes' })), 'Corriger le prix');
});

test('récapitulatif : produit simple', () => {
  const l = lignesRecapSimple({ ...formulaireSimpleVide(), nom: 'Brioche nature', rayon: 'Rayon test', prix: PRIX_B, enGrille: true });
  assert.deepEqual(l, ['Brioche nature', 'Rayon : Rayon test', `Prix : ${euros(PRIX_B)}`, 'Dans la grille de départ']);
  const vide = lignesRecapSimple({ ...formulaireSimpleVide(), nom: 'x' });
  assert.ok(vide.includes('Prix : à saisir'));
});

test('récapitulatif : gâteau avec tailles seulement, « rien au-dessus »', () => {
  const f = { ...formulaireGateauVide(), nom: 'Brésilienne', tailles: [{ parts: 6, prix: PRIX_A }, { parts: 8, prix: PRIX_B }] };
  assert.deepEqual(lignesRecapGateau(f), ['Brésilienne', `6 parts : ${euros(PRIX_A)}`, `8 parts : ${euros(PRIX_B)}`, 'Rien au-dessus']);
});

test('récapitulatif : prix par personne seul, avec minimum', () => {
  const f = { ...formulaireGateauVide(), nom: 'G', parPersonne: true, prixPar: PRIX_C, minimum: '12' };
  assert.deepEqual(lignesRecapGateau(f), ['G', `Au-dessus : ${euros(PRIX_C)} / personne`, 'Minimum : 12 parts']);
});

test('récapitulatif : tailles, prix par personne, sans minimum', () => {
  const f = { ...formulaireGateauVide(), nom: 'G', tailles: [{ parts: 4, prix: PRIX_A }], parPersonne: true, prixPar: PRIX_C };
  assert.deepEqual(lignesRecapGateau(f), ['G', `4 parts : ${euros(PRIX_A)}`, `Les autres tailles : ${euros(PRIX_C)} / personne`, 'Sans minimum de parts']);
});

// ------------------------------------------------------------ Doublon, actions, corps, manquants

const ligne = (o: Partial<ProduitAjouteVue['prix'][number]> = {}): ProduitAjouteVue['prix'][number] => ({
  libelle: 'x', cleCatalogue: 'k', base: 'piece', parts: null, prixCentimes: 1, prochainPrixCentimes: null, minimum: null, actif: true, ...o,
});
const simple = (cle: string, nom: string, rayon: string, actif = true): ProduitAjouteVue => ({ type: 'simple', cle, nom, rayon, actif, ajoutePar: PAR, prix: [ligne()] });
const gateau = (cle: string, nom: string, o: { actif?: boolean; parPersonne?: boolean; tailles?: number[] } = {}): ProduitAjouteVue => ({
  type: 'gateau', cle, nom, rayon: RAYON_GATEAUX_COMPTOIR, actif: o.actif ?? true, ajoutePar: PAR,
  prix: [...(o.tailles ?? [6]).map((p) => ligne({ parts: p, libelle: `${p}P` })), ...(o.parPersonne ? [ligne({ base: 'personne' })] : [])],
});
const refusDoublon = (rayon: string, nom: string, archive: boolean) =>
  signaler('ERR_PRODUIT_DEJA_AU_TARIF', { nom, archive }, { champ: 'nom', valeurProposee: { action: archive ? 'remettre' : 'voir', rayon, nom, sousCategorie: null } });

test('doublon : le rayon fait partie de la correspondance (même nom, deux rayons)', () => {
  const liste = [simple('a', 'Brioche', 'Rayon un', false), simple('b', 'Brioche', 'Rayon deux', true)];
  assert.equal(retrouverDoublon(liste, 'Rayon un', ' BRIOCHE ')?.cle, 'a');
  assert.equal(retrouverDoublon(liste, 'Rayon deux', 'brioche')?.cle, 'b');
  assert.equal(retrouverDoublon(liste, 'Rayon trois', 'Brioche'), undefined);
});

test('doublon : deux correspondances ou aucune → introuvable, jamais de devinette', () => {
  const liste = [simple('a', 'Brioche', 'Rayon un'), simple('b', 'Brioche', 'Rayon un')];
  assert.equal(retrouverDoublon(liste, 'Rayon un', 'Brioche'), undefined);
  assert.equal(retrouverDoublon([], 'Rayon un', 'Brioche'), undefined);
  assert.equal(retrouverDoublon(liste, undefined, 'Brioche'), undefined);
});

test('doublon d’un gâteau : rayon des tailles et rayon du prix par personne', () => {
  const g = gateau('g', 'Brésilienne', { parPersonne: true });
  assert.equal(retrouverDoublon([g], RAYON_GATEAUX_COMPTOIR, 'Brésilienne')?.cle, 'g');
  assert.equal(retrouverDoublon([g], RAYON_GATEAUX_SUR_COMMANDE, 'Brésilienne')?.cle, 'g');
  assert.equal(retrouverDoublon([gateau('h', 'Brésilienne')], RAYON_GATEAUX_SUR_COMMANDE, 'Brésilienne'), undefined);
});

test('sortie d’un doublon : remettre / voir / changer le nom, selon ce qui est vrai', () => {
  const retire = simple('a', 'Brioche', 'Rayon un', false);
  const actif = simple('b', 'Pain', 'Rayon un', true);
  const r = sortieDoublon(refusDoublon('Rayon un', 'Brioche', true), [retire, actif]);
  assert.equal(r.genre, 'remettre');
  assert.equal(r.libelle, 'Le remettre en vente');
  assert.equal(r.genre === 'remettre' ? r.produit.cle : '', 'a');
  const v = sortieDoublon(refusDoublon('Rayon un', 'Pain', false), [retire, actif]);
  assert.equal(v.genre, 'voir');
  assert.equal(v.libelle, 'Voir ce produit');
  // Produit du tarif importé : absent de la liste → jamais « voir » ni « remettre ».
  const importe = sortieDoublon(refusDoublon('Rayon un', 'Inconnu', true), [retire, actif]);
  assert.deepEqual(importe, { genre: 'nom', libelle: 'Changer le nom' });
  assert.equal(sortieDoublon(refusDoublon('Rayon deux', 'Pain', false), [retire, actif]).genre, 'nom');
});

test('actions d’une ligne : retirer / remettre une taille seulement sur un gâteau en vente', () => {
  const g = gateau('g', 'G', { tailles: [6, 8], parPersonne: true });
  g.prix[1] = { ...g.prix[1], actif: false };
  assert.deepEqual(actionsLigne(g, g.prix[0]), { changerPrix: true, retirerTaille: true, remettreTaille: false });
  assert.deepEqual(actionsLigne(g, g.prix[1]), { changerPrix: true, retirerTaille: false, remettreTaille: true });
  assert.deepEqual(actionsLigne(g, g.prix[2]), { changerPrix: true, retirerTaille: false, remettreTaille: false });
  const s = simple('s', 'S', 'R');
  assert.equal(actionsLigne(s, s.prix[0]).retirerTaille, false);
  const retire = gateau('r', 'R', { actif: false });
  assert.equal(actionsLigne(retire, retire.prix[0]).retirerTaille, false);
});

test('actions d’un produit : prix par personne seulement sur un gâteau en vente qui n’en a pas', () => {
  assert.equal(actionsProduit(gateau('g', 'G')).ajouterParPersonne, true);
  assert.equal(actionsProduit(gateau('g', 'G', { parPersonne: true })).ajouterParPersonne, false);
  assert.equal(actionsProduit(gateau('g', 'G', { actif: false })).ajouterParPersonne, false);
  assert.equal(actionsProduit(simple('s', 'S', 'R')).ajouterParPersonne, false);
  assert.equal(actionsProduit(simple('s', 'S', 'R')).ajouterTaille, false);
  assert.equal(actionsProduit(simple('s', 'S', 'R', false)).remettre, true);
  assert.equal(actionsProduit(simple('s', 'S', 'R')).corrigerNom, true);
});

test('corps des trois actions de gestion', () => {
  const g = gateau('g', 'G');
  assert.deepEqual(corpsRenommer(g, 'Nouveau'), { action: 'renommer', cle: 'g', type: 'gateau', nom: 'Nouveau' });
  assert.deepEqual(corpsBasculerTaille(g, 6, true), { action: 'retirerTaille', cle: 'g', parts: 6 });
  assert.deepEqual(corpsBasculerTaille(g, 6, false), { action: 'remettreTaille', cle: 'g', parts: 6 });
  assert.deepEqual(corpsParPersonne(g, PRIX_C, ' 12 ', PAR), { action: 'parPersonne', cle: 'g', prix: PRIX_C, minimum: '12', par: PAR });
  assert.equal(corpsParPersonne(g, PRIX_C, '', PAR).minimum, null);
  assert.equal(corpsParPersonne(g, '', '', PAR).prix, '');
});

test('manquants avant l’enregistrement : dit quoi, vide quand tout est là', () => {
  assert.deepEqual(manquantsSimple(formulaireSimpleVide()), ['Le nom', 'Le rayon', 'Le prix']);
  assert.deepEqual(manquantsSimple({ nom: 'x', rayon: 'r', prix: PRIX_B, enGrille: false }), []);
  assert.deepEqual(manquantsSimple({ nom: 'x', rayon: 'r', prix: '0', enGrille: false }), ['Le prix']);
  assert.deepEqual(manquantsGateau(formulaireGateauVide()), ['Le nom', 'Une taille, ou le prix par personne']);
  const f = { ...formulaireGateauVide(), nom: 'G', tailles: [{ parts: 6, prix: '' }], parPersonne: true, prixPar: '' };
  assert.deepEqual(manquantsGateau(f), ['Le prix des 6 parts', 'Le prix par personne']);
  assert.deepEqual(manquantsGateau({ ...f, tailles: [{ parts: 6, prix: PRIX_A }], prixPar: PRIX_C }), []);
});

// ------------------------------------------------------------ Dernière taille, et accord écran / route

test('dernière taille active : seule la dernière taille fixe active d’un gâteau', () => {
  const une = gateau('g', 'G', { tailles: [10] });
  assert.equal(derniereTailleActive(une, 10), true);
  const deux = gateau('g', 'G', { tailles: [10, 15] });
  assert.equal(derniereTailleActive(deux, 10), false);
  deux.prix[0] = { ...deux.prix[0], actif: false };
  assert.equal(derniereTailleActive(deux, 15), true);
  assert.equal(derniereTailleActive(deux, 10), false);
  assert.equal(derniereTailleActive(simple('s', 'S', 'R'), 6), false);
});

test('garde-fou : chaque corps construit par l’écran est accepté par la route et lu comme prévu', () => {
  const centimes = (t: string): number => {
    const r = lireMontant(t);
    assert.ok(r.ok);
    return r.donnees;
  };
  const dit = <T>(r: { ok: boolean; donnees?: T }): T => {
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.donnees as T;
  };
  const g = gateau('g', 'G', { tailles: [6, 8] });

  const s = dit(lirePost(corpsSimple({ nom: 'Brioche', rayon: 'Rayon test', prix: PRIX_B, enGrille: true }, PAR)));
  assert.deepEqual(s, { type: 'simple', par: PAR, saisie: { nom: 'Brioche', rayon: 'Rayon test', prixCentimes: centimes(PRIX_B), enGrille: true } });

  const f = { ...formulaireGateauVide(), nom: 'G', tailles: [{ parts: 6, prix: PRIX_A }, { parts: 8, prix: PRIX_B }], parPersonne: true, prixPar: PRIX_C, minimum: '12' };
  assert.deepEqual(dit(lirePost(corpsGateau(f, PAR))), {
    type: 'gateau', par: PAR,
    saisie: { nom: 'G', tailles: [{ parts: 6, prixCentimes: centimes(PRIX_A) }, { parts: 8, prixCentimes: centimes(PRIX_B) }], parPersonne: { prixCentimes: centimes(PRIX_C), minimum: 12 } },
  });
  assert.equal(dit(lirePost(corpsGateau({ ...f, minimum: '' }, PAR))).type, 'gateau');

  assert.deepEqual(dit(lirePatch(corpsPrix('cle-prix', PRIX_B, PAR))), { action: 'prix', cleCatalogue: 'cle-prix', prixCentimes: centimes(PRIX_B), par: PAR });
  assert.deepEqual(dit(lirePatch(corpsBasculerProduit(g, true))), { action: 'basculer', cle: 'g', type: 'gateau', actif: false });
  assert.deepEqual(dit(lirePatch(corpsBasculerProduit(g, false))), { action: 'basculer', cle: 'g', type: 'gateau', actif: true });
  assert.deepEqual(dit(lirePatch(corpsAjouterTaille(g, 10, PRIX_A, PAR))), { action: 'ajouterTaille', cle: 'g', parts: 10, prixCentimes: centimes(PRIX_A), par: PAR });
  assert.deepEqual(dit(lirePatch(corpsBasculerTaille(g, 6, true))), { action: 'basculerTaille', cle: 'g', parts: 6, actif: false });
  assert.deepEqual(dit(lirePatch(corpsBasculerTaille(g, 6, false))), { action: 'basculerTaille', cle: 'g', parts: 6, actif: true });
  assert.deepEqual(dit(lirePatch(corpsParPersonne(g, PRIX_C, '12', PAR))), { action: 'parPersonne', cle: 'g', prixCentimes: centimes(PRIX_C), minimum: 12, par: PAR });
  assert.deepEqual(dit(lirePatch(corpsParPersonne(g, PRIX_C, '', PAR))), { action: 'parPersonne', cle: 'g', prixCentimes: centimes(PRIX_C), minimum: null, par: PAR });
  assert.deepEqual(dit(lirePatch(corpsRenommer(g, 'Nouveau'))), { action: 'renommer', cle: 'g', type: 'gateau', nom: 'Nouveau' });
});

test('récapitulatif : tailles fixes 6 et 8 + prix par personne → « Les autres tailles », jamais « Au-dessus »', () => {
  const f = {
    ...formulaireGateauVide(),
    nom: 'G',
    tailles: [{ parts: 6, prix: PRIX_A }, { parts: 8, prix: PRIX_B }],
    parPersonne: true,
    prixPar: PRIX_C,
    minimum: '12',
  };
  const l = lignesRecapGateau(f);
  assert.ok(l.includes(`Les autres tailles : ${euros(PRIX_C)} / personne`));
  assert.ok(!l.some((x) => x.startsWith('Au-dessus')));
});

test('taille trop grande qui est la dernière en vente : la fenêtre dit le détour (8 depuis la constante, N depuis le refus)', () => {
  const une = gateau('g', 'G', { tailles: [10] });
  const refus = signaler('ERR_TAILLE_FIXE_TROP_GRANDE', { parts: 10, maximum: TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE }, { champ: 'tailles', valeurProposee: 10 });
  assert.equal(
    consigneTailleTropGrande(refus, une),
    `Ajoutez d’abord une taille de ${TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE} parts ou moins, puis retirez celle de 10 parts.`,
  );
  // Une autre taille reste en vente : la sortie « Retirer la taille » est vraie, pas de détour.
  assert.equal(consigneTailleTropGrande(refus, gateau('g', 'G', { tailles: [10, 15] })), null);
  // Autre refus : rien.
  assert.equal(consigneTailleTropGrande(signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prix' }), une), null);
});

// ------------------------------------------------------------ Essai réel (30/11/2026) — D1 : minimum + tailles fixes

test('D1 : le minimum ne se propose que sans taille fixe ; cocher une taille retire le minimum saisi et le dit', () => {
  let f = { ...formulaireGateauVide(), nom: 'Royal chocolat', parPersonne: true, prixPar: PRIX_C };
  assert.equal(minimumPropose(f), true);
  f = { ...f, minimum: '10' };
  const coche = basculerTaille(f, 6, STANDARD);
  assert.equal(minimumPropose(coche), false);
  assert.equal(coche.minimum, '', 'retiré de l’envoi');
  assert.equal(avisMinimumRetire(coche), 'Minimum de 10 parts retiré : un gâteau avec des tailles fixes n’a pas de minimum.');
  assert.equal(corpsGateau(fixerPrixTaille(coche, 6, PRIX_A), PAR).parPersonne?.minimum, null);
  // Une deuxième taille : l'avis reste ; plus aucune taille : l'avis disparaît, le minimum se propose de nouveau.
  const deux = basculerTaille(coche, 8, STANDARD);
  assert.equal(avisMinimumRetire(deux), avisMinimumRetire(coche));
  const aucune = basculerTaille(basculerTaille(deux, 6, STANDARD), 8, STANDARD);
  assert.equal(avisMinimumRetire(aucune), null);
  assert.equal(minimumPropose(aucune), true);
  // Sans minimum saisi : aucun avis.
  assert.equal(avisMinimumRetire(basculerTaille({ ...f, minimum: '' }, 6, STANDARD)), null);
});

test('D1 : refus « minimum avec tailles fixes » → « Retirer le minimum » vide le minimum en un geste ; « taille avec minimum » → « Fermer »', () => {
  const r = signaler('ERR_MINIMUM_AVEC_TAILLES_FIXES', { minimum: 10 }, { champ: 'minimum', valeurProposee: null });
  assert.equal(libelleSortie(r), 'Retirer le minimum');
  const f = { ...formulaireGateauVide(), nom: 'G', tailles: [{ parts: 6, prix: PRIX_A }], parPersonne: true, prixPar: PRIX_C, minimum: '10' };
  assert.equal(appliquerProposition(f, r.code, r.valeurProposee, STANDARD)?.minimum, '');
  const t = signaler('ERR_TAILLE_AVEC_MINIMUM', { nom: 'Trianon', minimum: 15 }, { champ: 'parts' });
  assert.equal(libelleSortie(t), 'Fermer');
});

test('D1 : « Ajouter un prix par personne » sans champ minimum sur un gâteau qui a des tailles (même retirées)', () => {
  assert.equal(minimumProposeAuGateau(gateau('g', 'G', { tailles: [6] })), false);
  const retiree = gateau('g', 'G', { tailles: [6] });
  retiree.prix[0] = { ...retiree.prix[0], actif: false };
  assert.equal(minimumProposeAuGateau(retiree), false);
  assert.equal(minimumProposeAuGateau(gateau('g', 'G', { tailles: [], parPersonne: true })), true);
});

test('D1 garde-fou : corps de l’écran après « cocher une taille » et prix par personne sans minimum, lus par la route', () => {
  const f = basculerTaille({ ...formulaireGateauVide(), nom: 'Royal chocolat', parPersonne: true, prixPar: PRIX_C, minimum: '10' }, 6, STANDARD);
  const post = lirePost(corpsGateau(fixerPrixTaille(f, 6, PRIX_A), PAR));
  assert.ok(post.ok && post.donnees.type === 'gateau');
  assert.equal(post.ok && post.donnees.type === 'gateau' ? post.donnees.saisie.parPersonne?.minimum : 'x', null);
  const patch = lirePatch(corpsParPersonne(gateau('g', 'G', { tailles: [6] }), PRIX_C, '', PAR));
  assert.ok(patch.ok && patch.donnees.action === 'parPersonne' && patch.donnees.minimum === null);
});

// ------------------------------------------------------------ Essai réel (30/11/2026) — D2 : prénom vide

test('D2 : prénom vide → refusé AVANT l’envoi, message humain sur le champ « par » ; prénom écrit → rien', () => {
  for (const vide of ['', '   ']) {
    const r = refusPrenomVide(vide);
    assert.ok(r);
    assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
    assert.equal(r.champ, 'par');
    assert.equal(r.message, 'Écrivez votre prénom pour enregistrer.');
  }
  assert.equal(refusPrenomVide(PAR), null);
});

test('D2 : aucun bouton « Remplir « champ » », que le refus vienne de l’écran ou de la route', () => {
  const ecran = refusPrenomVide('');
  assert.ok(ecran);
  const route = lirePost({ type: 'simple', nom: 'x', rayon: 'r', prix: PRIX_B, enGrille: false, par: '' });
  assert.ok(!route.ok);
  assert.equal(route.message, 'Écrivez votre prénom pour enregistrer.');
  for (const r of [ecran, route]) {
    assert.equal(libelleSortie(r), 'Remplir « prénom »');
  }
  // Autres champs obligatoires de ces fenêtres : jamais « champ » dans le bouton.
  for (const champ of ['nom', 'rayon', 'tailles', 'minimum', 'parts', 'autre']) {
    const l = libelleSortie(signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'x' }, { champ }));
    assert.ok(l === undefined || !l.includes('« champ »'), `${champ} : ${l}`);
  }
});

// ------------------------------------------------------------ Prix du tarif (R81)

/** Ligne de test : prix en centimes de test, sans valeur réelle. */
const ligneTarif = (nom: string, rayon: string, autre: Partial<LignePrixTarif> = {}): LignePrixTarif => ({
  cleCatalogue: `cle-${nom}`,
  nom,
  rayon,
  sousCategorie: null,
  unite: 'piece',
  regimePrix: 'A',
  basePrix: 'piece',
  plancher: false,
  prixCentimes: 1,
  prochainPrixCentimes: null,
  prochainPrixLe: null,
  ajoute: false,
  ...autre,
});
const TARIF = [ligneTarif('Éclair café', 'Individuelle'), ligneTarif('Pain gris', 'Boulangerie'), ligneTarif('Sellou', 'Oriental', { unite: 'kg', basePrix: 'kg' })];

test('prix du tarif : rien sous 2 lettres', () => {
  assert.deepEqual(filtrerPrixTarif(TARIF, ''), []);
  assert.deepEqual(filtrerPrixTarif(TARIF, 'e'), []);
  assert.deepEqual(filtrerPrixTarif(TARIF, ' p '), []);
});

test('prix du tarif : « eclair » trouve « Éclair café » (accents et casse ignorés)', () => {
  assert.deepEqual(filtrerPrixTarif(TARIF, 'eclair').map((l) => l.nom), ['Éclair café']);
  assert.deepEqual(filtrerPrixTarif(TARIF, 'ÉCLAIR').map((l) => l.nom), ['Éclair café']);
});

test('prix du tarif : la recherche trouve aussi par rayon', () => {
  assert.deepEqual(filtrerPrixTarif(TARIF, 'orient').map((l) => l.nom), ['Sellou']);
  assert.deepEqual(filtrerPrixTarif(TARIF, 'boulang').map((l) => l.nom), ['Pain gris']);
});

test('prix du tarif : espaces en trop ignorés, nom à la lettre', () => {
  const r = filtrerPrixTarif(TARIF, '  pain   gris ');
  assert.equal(r.length, 1);
  assert.equal(r[0].nom, 'Pain gris');
});

test('libellé du prix : les cinq cas', () => {
  assert.equal(libelleDuPrix({ basePrix: 'piece', plancher: false }), 'la pièce');
  assert.equal(libelleDuPrix({ basePrix: 'kg', plancher: false }), 'le kilo');
  assert.equal(libelleDuPrix({ basePrix: 'personne', plancher: true }), 'par personne, à partir de');
  assert.equal(libelleDuPrix({ basePrix: 'personne', plancher: false }), 'par personne');
  assert.equal(libelleDuPrix({ basePrix: 'forfait', plancher: false }), 'forfait');
});

test('libellé du prix : un plancher à la pièce dit « à partir de » (jamais présenté comme un prix fixe)', () => {
  assert.equal(libelleDuPrix({ basePrix: 'piece', plancher: true }), 'la pièce, à partir de');
  assert.notEqual(libelleDuPrix({ basePrix: 'piece', plancher: true }), libelleDuPrix({ basePrix: 'piece', plancher: false }));
});

test('prochain prix : « Demain » seulement si la version commence le lendemain, sinon « À partir du JJ/MM/AAAA »', () => {
  assert.equal(quandProchainPrix('2026-12-13', '2026-12-12'), 'Demain');
  assert.equal(quandProchainPrix('2026-12-22', '2026-12-12'), 'À partir du 22/12/2026');
  assert.equal(quandProchainPrix('2027-01-01', '2026-12-31'), 'Demain', 'passage d’année');
  assert.equal(quandProchainPrix('2026-12-12', '2026-12-12'), 'À partir du 12/12/2026', 'jamais « Demain » pour aujourd’hui');
  assert.equal(quandProchainPrix(null, '2026-12-12'), null);
});

// ------------------------------------------------------------ Tailles des gâteaux (R87)

const PRIX_TAILLE = 2400;
const taille = (parts: number, fermee: boolean, partsMin: number | null = null): TailleReglableVue => ({
  cle: `g/${parts}`,
  parts,
  partsMin,
  fermee,
  libelle: `Gâteau ${parts}P`,
  prixCentimes: partsMin === null ? PRIX_TAILLE : null,
});
const GATEAUX: GateauReglableVue[] = [
  { surCommande: 'a', gout: 'Fraisier', libelle: 'Fraisier', tailles: [taille(4, true), taille(6, false), taille(8, false)] },
  { surCommande: 'b', gout: null, libelle: 'Crème fraîche', tailles: [taille(4, true, 6), taille(6, false)] },
];

test('tailles : recherche vide = tous ; « creme » trouve « Crème fraîche » ; rien sinon', () => {
  assert.equal(filtrerGateaux(GATEAUX, '').length, 2);
  assert.deepEqual(filtrerGateaux(GATEAUX, 'CREME').map((g) => g.libelle), ['Crème fraîche']);
  assert.deepEqual(filtrerGateaux(GATEAUX, 'frais').map((g) => g.libelle), ['Fraisier']);
  assert.deepEqual(filtrerGateaux(GATEAUX, 'zzz'), []);
});

test('tailles : texte des cases (fermée / ouverte, case à seuil sans « P »)', () => {
  assert.equal(texteCaseTaille(GATEAUX[0]!.tailles[0]!), '4P fermée');
  assert.equal(texteCaseTaille(GATEAUX[0]!.tailles[1]!), '6P ✓');
  assert.equal(texteCaseTaille(GATEAUX[1]!.tailles[0]!), '4 fermée');
});

test('tailles : question, phrase sans prix du tarif (aucun montant), note de succès', () => {
  assert.equal(questionTaille(GATEAUX[0]!.tailles[0]!), 'Rouvrir cette taille ?');
  assert.equal(questionTaille(GATEAUX[0]!.tailles[1]!), 'Fermer cette taille ?');
  const phrase = texteSansPrixDuTarif(GATEAUX[1]!.tailles[0]!);
  assert.match(phrase, /prix par personne/);
  assert.doesNotMatch(phrase, /€/);
  assert.match(noteTailleChangee('Fraisier 4P', false), /rouverte/);
  assert.match(noteTailleChangee('Fraisier 4P', true), /fermée/);
});

test('tailles : la question suit l’action figée à l’ouverture, pas l’état relu', () => {
  assert.equal(questionAction(true), 'Fermer cette taille ?');
  assert.equal(questionAction(false), 'Rouvrir cette taille ?');
  assert.equal(questionTaille(GATEAUX[0]!.tailles[0]!), questionAction(false));
});

test('tailles : le texte « vaut tout de suite… » n’est écrit qu’UNE fois (formulaireAjout), jamais dans un composant', () => {
  assert.match(TEXTE_EFFET_TAILLE, /vaut tout de suite/);
  assert.match(TEXTE_EFFET_TAILLE, /prochaine ouverture du formulaire/);
  const dossier = new URL('.', import.meta.url);
  for (const nom of readdirSync(dossier).filter((f) => f.endsWith('.tsx'))) {
    const source = readFileSync(new URL(nom, dossier), 'utf8');
    assert.doesNotMatch(source, /prochaine ouverture/, `${nom} recopie le texte`);
    assert.doesNotMatch(source, /vaut tout de suite/, `${nom} recopie le texte`);
  }
});

test('ouverture depuis l’assistant : taille inconnue → message qui dit quoi faire, jamais muet', () => {
  const v = verdictTaille(GATEAUX, 'cle/inconnue', true);
  assert.equal(v.ok, false);
  if (!v.ok) {
    assert.match(v.message, /Cherchez le gâteau/);
    assert.ok(v.titre.length > 0 && v.bouton.length > 0);
  }
});

test('ouverture depuis l’assistant : taille déjà dans l’état demandé → message, pas de fenêtre qui ferait l’inverse', () => {
  const fermee = verdictTaille(GATEAUX, 'g/4', true);
  assert.equal(fermee.ok, false);
  if (!fermee.ok) assert.match(fermee.message, /Gâteau 4P est déjà fermée/);
  const ouverte = verdictTaille(GATEAUX, 'g/6', false);
  assert.equal(ouverte.ok, false);
  if (!ouverte.ok) assert.match(ouverte.message, /déjà ouverte/);
  // L'état demandé n'est pas encore atteint : la fenêtre s'ouvre.
  assert.deepEqual(verdictTaille(GATEAUX, 'g/4', false), { ok: true });
  assert.deepEqual(verdictTaille(GATEAUX, 'g/6', true), { ok: true });
});

test('ouverture depuis l’assistant : retirer / remettre un produit ajouté, taille retirée ou remise', () => {
  const g = gateau('g', 'Brésilienne', { tailles: [4, 6] });
  const retire = { ...gateau('h', 'Opéra'), actif: false };
  assert.deepEqual(verdictActionProduit(g, 'retirer', null), { ok: true });
  assert.equal(verdictActionProduit(retire, 'retirer', null).ok, false);
  assert.deepEqual(verdictActionProduit(retire, 'remettre', null), { ok: true });
  assert.equal(verdictActionProduit(g, 'remettre', null).ok, false);
  assert.deepEqual(verdictActionProduit(g, 'renommer', null), { ok: true });
  assert.deepEqual(verdictActionProduit(g, 'fermer_taille', 6), { ok: true });
  assert.equal(verdictActionProduit(g, 'ouvrir_taille', 6).ok, false, 'une taille en vente ne s’ouvre pas');
  const sans4 = { ...g, prix: g.prix.map((l) => (l.parts === 4 ? { ...l, actif: false } : l)) };
  assert.equal(verdictActionProduit(sans4, 'fermer_taille', 4).ok, false);
  assert.deepEqual(verdictActionProduit(sans4, 'ouvrir_taille', 4), { ok: true });
  const inconnue = verdictActionProduit(g, 'fermer_taille', 15);
  assert.equal(inconnue.ok, false);
  if (!inconnue.ok) assert.match(inconnue.message, /pas de taille de 15 parts/);
  assert.equal(verdictActionProduit(retire, 'fermer_taille', 6).ok, false, 'produit retiré : remettre d’abord');
});

test('prix proposé : le texte dit « à confirmer » et ne contient aucun montant', () => {
  assert.match(TEXTE_PRIX_A_CONFIRMER, /à confirmer/);
  assert.doesNotMatch(TEXTE_PRIX_A_CONFIRMER, /\d/);
});

test('ouverture depuis l’assistant : produit introuvable → message et sortie vers la recherche', () => {
  const r = refusProduitIntrouvable();
  assert.match(r.message, /Cherchez-le par son nom/);
  assert.ok(r.titre.length > 0 && r.bouton.length > 0);
});

test('ouverture depuis l’assistant : produit ajouté introuvable, nom proposé « à confirmer »', () => {
  const r = refusProduitAjouteIntrouvable();
  assert.match(r.message, /Produits ajoutés par le manager/);
  assert.ok(r.titre.length > 0 && r.bouton.length > 0);
  assert.match(TEXTE_NOM_A_CONFIRMER, /à confirmer/);
});

test('ouverture depuis l’assistant : fiche illisible → message avec sa sortie', () => {
  const r = refusFicheIllisible();
  assert.match(r.message, /Revenez à l’assistant/);
  assert.ok(r.titre.length > 0 && r.bouton.length > 0);
});

test('prix proposé : enregistrement inactif tant qu’il n’est ni confirmé ni retapé, et la raison est dite', () => {
  const depart = '1,60';
  assert.deepEqual(prixPretAEnregistrer(depart, depart, false), { pret: false, pourquoi: TEXTE_PRIX_NON_CONFIRME });
  // Même montant écrit autrement : toujours le prix proposé.
  assert.equal(prixPretAEnregistrer(depart, '1,6', false).pret, false);
  assert.equal(prixPretAEnregistrer(depart, depart, true).pret, true, 'confirmé');
  assert.equal(prixPretAEnregistrer(depart, '2', false).pret, true, 'retapé');
  assert.equal(prixPretAEnregistrer(depart, '', false).pret, true, 'effacé : le serveur le refusera avec sa sortie');
  // Hors assistant : aucun changement.
  assert.deepEqual(prixPretAEnregistrer(undefined, '', false), { pret: true, pourquoi: null });
  assert.equal(prixNormalise('1,6'), prixNormalise('1,60'));
});
