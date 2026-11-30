// node --test src/components/reglages/formulaireAjout.test.ts
// Logique pure du formulaire « Produits » des réglages (aucun prix réel : valeurs de test nommées).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signaler } from '../../domaine/messages.ts';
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
  retrouverProduit,
  taillesOffertes,
} from './formulaireAjout.ts';

const PAR = 'Nadia';
const STANDARD = [4, 6, 8, 10, 15, 20];
const PRIX_A = '27';
const PRIX_B = '1,60';
const PRIX_C = '3,5';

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

test('retrouver un produit de la liste par son nom (casse et accents ignorés)', () => {
  const liste = [{ cle: 'a', nom: 'Brésilienne' }, { cle: 'b', nom: 'Brioche nature' }];
  assert.equal(retrouverProduit(liste, ' brESILIENNE ')?.cle, 'a');
  assert.equal(retrouverProduit(liste, 'Inconnu'), undefined);
});

test('récapitulatif : produit simple', () => {
  const l = lignesRecapSimple({ ...formulaireSimpleVide(), nom: 'Brioche nature', rayon: 'Rayon test', prix: PRIX_B, enGrille: true });
  assert.deepEqual(l, ['Brioche nature', 'Rayon : Rayon test', 'Prix : 1,60 €', 'Dans la grille de départ']);
  const vide = lignesRecapSimple({ ...formulaireSimpleVide(), nom: 'x' });
  assert.ok(vide.includes('Prix : à saisir'));
});

test('récapitulatif : gâteau avec tailles seulement, « rien au-dessus »', () => {
  const f = { ...formulaireGateauVide(), nom: 'Brésilienne', tailles: [{ parts: 6, prix: PRIX_A }, { parts: 8, prix: PRIX_B }] };
  assert.deepEqual(lignesRecapGateau(f), ['Brésilienne', '6 parts : 27,00 €', '8 parts : 1,60 €', 'Rien au-dessus']);
});

test('récapitulatif : prix par personne seul, avec minimum', () => {
  const f = { ...formulaireGateauVide(), nom: 'G', parPersonne: true, prixPar: PRIX_C, minimum: '12' };
  assert.deepEqual(lignesRecapGateau(f), ['G', 'Au-dessus : 3,50 € / personne', 'Minimum : 12 parts']);
});

test('récapitulatif : tailles, prix par personne, sans minimum', () => {
  const f = { ...formulaireGateauVide(), nom: 'G', tailles: [{ parts: 4, prix: PRIX_A }], parPersonne: true, prixPar: PRIX_C };
  assert.deepEqual(lignesRecapGateau(f), ['G', '4 parts : 27,00 €', 'Au-dessus : 3,50 € / personne', 'Sans minimum de parts']);
});
