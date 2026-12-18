// src/components/assistant/preremplissageReglage.test.ts — fiche de réglage → fenêtre de Réglages préremplie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLE_PREREMPLISSAGE_REGLAGE,
  fenetreProduit,
  formGateauDepuis,
  formSimpleDepuis,
  issuePrix,
  issueReglage,
  lirePreremplissageReglage,
  preremplirReglage,
  refusBloqueLOuverture,
  rubriqueReglage,
  saisieGateau,
  saisieSimple,
  sortieRefusReglage,
  texteBoutonReglage,
  textePrixDicte,
} from './preremplissageReglage.ts';
import type { FicheReglage, PropositionReglage } from '../../domaine/assistantReglages.ts';
import { signaler } from '../../domaine/messages.ts';

type Produit = Extract<PropositionReglage, { genre: 'produit' }>;

// Montants fictifs en centimes entiers (jamais un prix du tarif).
const PRIX_A = 321;
const PRIX_B = 654;

const produit = (p: Partial<Produit> = {}): Produit => ({
  genre: 'produit',
  nom: ' Tarte exemple ',
  type: { valeur: 'simple', origine: 'dit' },
  rayon: { valeur: 'Rayon exemple', origine: 'dit' },
  prixDicteCentimes: PRIX_A,
  tailles: [],
  prixParPersonneDicteCentimes: null,
  minimum: null,
  ...p,
});
const fiche = (proposition: PropositionReglage): FicheReglage => ({ proposition, titre: 't', lignes: [], refus: [], aCompleter: [] });

test('preremplirReglage : un champ proposé non confirmé est absent, un champ dit ou confirmé est gardé', () => {
  const p = produit({ type: { valeur: 'par_personne', origine: 'propose' }, rayon: { valeur: 'Rayon exemple', origine: 'propose' }, prixDicteCentimes: null });
  const sans = preremplirReglage(fiche(p), 5, []).proposition as Produit;
  assert.equal(sans.type, null);
  assert.equal(sans.rayon, null);
  const type = preremplirReglage(fiche(p), 5, ['type']).proposition as Produit;
  assert.deepEqual(type.type, { valeur: 'par_personne', origine: 'propose' });
  assert.equal(type.rayon, null);
  const rayon = preremplirReglage(fiche(p), 5, ['rayon']).proposition as Produit;
  assert.equal(rayon.type, null);
  assert.equal(rayon.rayon?.valeur, 'Rayon exemple');
  // Dit par le manager : gardé sans confirmation.
  const dit = preremplirReglage(fiche(produit()), 5, []).proposition as Produit;
  assert.equal(dit.type?.valeur, 'simple');
  assert.equal(dit.rayon?.valeur, 'Rayon exemple');
});

test('preremplirReglage : les prix dictés sont gardés (ils se valident dans la fenêtre), la demande et les confirmations suivent', () => {
  const p = produit({ type: { valeur: 'tailles_puis_par_personne', origine: 'dit' }, prixDicteCentimes: null, tailles: [{ parts: 6, prixDicteCentimes: PRIX_A }], prixParPersonneDicteCentimes: PRIX_B });
  const r = preremplirReglage(fiche(p), 9, ['rayon']);
  assert.equal(r.demandeId, 9);
  assert.deepEqual(r.confirmes, ['rayon']);
  const garde = r.proposition as Produit;
  assert.equal(garde.tailles[0].prixDicteCentimes, PRIX_A);
  assert.equal(garde.prixParPersonneDicteCentimes, PRIX_B);
  const prix: PropositionReglage = { genre: 'prix', produitId: 'cle', prixDicteCentimes: PRIX_A };
  assert.deepEqual(preremplirReglage(fiche(prix), 9, []).proposition, prix);
});

test('preremplirReglage : prix, action et taille passent tels quels', () => {
  const autres: PropositionReglage[] = [
    { genre: 'taille', cle: 'a/4p', fermer: true },
    { genre: 'action_produit', produitId: 'k', action: 'renommer', nouveauNom: 'Nom', parts: null },
  ];
  for (const p of autres) assert.deepEqual(preremplirReglage(fiche(p), 1, []).proposition, p);
});

test('lirePreremplissageReglage : relit ce qui a été écrit', () => {
  const ecrit = preremplirReglage(fiche(produit({ nom: 'Tarte exemple' })), 4, ['type']);
  assert.deepEqual(lirePreremplissageReglage(JSON.stringify(ecrit)), ecrit);
  const taille = preremplirReglage(fiche({ genre: 'taille', cle: 'a/4p', fermer: false }), 8, []);
  assert.deepEqual(lirePreremplissageReglage(JSON.stringify(taille)), taille);
});

test('lirePreremplissageReglage : JSON abîmé, absent ou mal formé → null', () => {
  assert.equal(lirePreremplissageReglage(null), null);
  assert.equal(lirePreremplissageReglage('{'), null);
  assert.equal(lirePreremplissageReglage('[]'), null);
  assert.equal(lirePreremplissageReglage('"x"'), null);
  const bon = { demandeId: 4, proposition: { genre: 'taille', cle: 'a/4p', fermer: true }, confirmes: [] as unknown[] };
  assert.notEqual(lirePreremplissageReglage(JSON.stringify(bon)), null);
  for (const mauvais of [
    { ...bon, demandeId: 0 },
    { ...bon, demandeId: 1.5 },
    { ...bon, demandeId: '4' },
    { ...bon, confirmes: 'type' },
    { ...bon, confirmes: [1] },
    { ...bon, proposition: { genre: 'taille', cle: 'a/4p' } },
    { ...bon, proposition: { genre: 'inconnu' } },
    { ...bon, proposition: { ...bon.proposition, surplus: 1 } },
    { ...bon, surplus: 1 },
    { demandeId: 4, proposition: bon.proposition },
  ]) {
    assert.equal(lirePreremplissageReglage(JSON.stringify(mauvais)), null, JSON.stringify(mauvais));
  }
});

test('clé de session', () => {
  assert.equal(CLE_PREREMPLISSAGE_REGLAGE, 'boulangerie:assistant:reglage');
});

test('fenetreProduit : le type dit décide ; sans type, ce qui a été dit', () => {
  assert.equal(fenetreProduit(produit()), 'simple');
  assert.equal(fenetreProduit(produit({ type: { valeur: 'tailles_fixes', origine: 'dit' } })), 'gateau');
  assert.equal(fenetreProduit(produit({ type: { valeur: 'par_personne', origine: 'dit' } })), 'gateau');
  assert.equal(fenetreProduit(produit({ type: null, tailles: [{ parts: 6, prixDicteCentimes: null }], prixDicteCentimes: null })), 'gateau');
  assert.equal(fenetreProduit(produit({ type: null, prixDicteCentimes: null, prixParPersonneDicteCentimes: PRIX_A })), 'gateau');
  assert.equal(fenetreProduit(produit({ type: null, prixDicteCentimes: null, minimum: 20 })), 'gateau');
  assert.equal(fenetreProduit(produit({ type: null })), 'simple');
  assert.equal(fenetreProduit(produit({ type: null, prixDicteCentimes: null })), 'simple');
});

test('formSimpleDepuis : nom, rayon connu, prix dicté au format du champ ; rayon inconnu non posé', () => {
  const f = formSimpleDepuis(produit(), ['Rayon exemple', 'Autre']);
  assert.equal(f.nom, 'Tarte exemple');
  assert.equal(f.rayon, 'Rayon exemple');
  assert.equal(f.prix, textePrixDicte(PRIX_A));
  assert.equal(f.enGrille, false);
  assert.equal(formSimpleDepuis(produit(), ['Autre']).rayon, null);
  assert.equal(formSimpleDepuis(produit({ rayon: null, prixDicteCentimes: null }), ['Autre']).rayon, null);
  assert.equal(formSimpleDepuis(produit({ prixDicteCentimes: null }), []).prix, '');
});

test('formGateauDepuis : tailles triées avec leur prix dicté, prix par personne et minimum', () => {
  const p = produit({
    type: { valeur: 'tailles_puis_par_personne', origine: 'dit' },
    prixDicteCentimes: null,
    tailles: [{ parts: 8, prixDicteCentimes: null }, { parts: 6, prixDicteCentimes: PRIX_A }],
    prixParPersonneDicteCentimes: PRIX_B,
  });
  const f = formGateauDepuis(p);
  assert.deepEqual(f.tailles, [{ parts: 6, prix: textePrixDicte(PRIX_A) }, { parts: 8, prix: '' }]);
  assert.equal(f.parPersonne, true);
  assert.equal(f.prixPar, textePrixDicte(PRIX_B));
  assert.equal(f.nom, 'Tarte exemple');
  const fixes = formGateauDepuis(produit({ type: { valeur: 'tailles_fixes', origine: 'dit' }, prixDicteCentimes: null, tailles: [{ parts: 4, prixDicteCentimes: null }] }));
  assert.equal(fixes.parPersonne, false);
  const parPers = formGateauDepuis(produit({ type: { valeur: 'par_personne', origine: 'dit' }, prixDicteCentimes: null, minimum: 20 }));
  assert.equal(parPers.parPersonne, true);
  assert.equal(parPers.minimum, '20');
  assert.equal(parPers.prixPar, '');
  // Sans type : ce qui a été dit.
  assert.equal(formGateauDepuis(produit({ type: null, prixDicteCentimes: null, prixParPersonneDicteCentimes: PRIX_B })).parPersonne, true);
  assert.equal(formGateauDepuis(produit({ type: null, prixDicteCentimes: null, tailles: [{ parts: 6, prixDicteCentimes: null }] })).parPersonne, false);
});

test('issueReglage : confirmee si rien de prérempli n’a changé, corrigée sinon (espaces et grille ignorés)', () => {
  const depart = formSimpleDepuis(produit(), ['Rayon exemple']);
  assert.equal(issueReglage(saisieSimple(depart), saisieSimple({ ...depart, nom: '  Tarte exemple', enGrille: true })), 'confirmee');
  assert.equal(issueReglage(saisieSimple(depart), saisieSimple({ ...depart, prix: textePrixDicte(PRIX_B) })), 'confirmee_corrigee');
  assert.equal(issueReglage(saisieSimple(depart), saisieSimple({ ...depart, rayon: 'Autre' })), 'confirmee_corrigee');
  const g = formGateauDepuis(produit({ type: { valeur: 'tailles_fixes', origine: 'dit' }, prixDicteCentimes: null, tailles: [{ parts: 6, prixDicteCentimes: PRIX_A }] }));
  assert.equal(issueReglage(saisieGateau(g), saisieGateau({ ...g })), 'confirmee');
  assert.equal(issueReglage(saisieGateau(g), saisieGateau({ ...g, tailles: [] })), 'confirmee_corrigee');
  assert.equal(issueReglage(saisieGateau(g), saisieGateau({ ...g, parPersonne: true, prixPar: textePrixDicte(PRIX_B) })), 'confirmee_corrigee');
});

test('texteBoutonReglage : un verbe par action, écrit par l’application', () => {
  assert.equal(texteBoutonReglage(produit()), 'Ouvrir la fiche produit');
  assert.equal(texteBoutonReglage({ genre: 'prix', produitId: 'k', prixDicteCentimes: PRIX_A }), 'Changer le prix');
  assert.equal(texteBoutonReglage({ genre: 'taille', cle: 'a/4p', fermer: true }), 'Fermer');
  assert.equal(texteBoutonReglage({ genre: 'taille', cle: 'a/4p', fermer: false }), 'Ouvrir');
  const action = (a: Extract<PropositionReglage, { genre: 'action_produit' }>['action']): PropositionReglage => ({ genre: 'action_produit', produitId: 'k', action: a, nouveauNom: a === 'renommer' ? 'X' : null, parts: a.endsWith('_taille') ? 6 : null });
  assert.equal(texteBoutonReglage(action('renommer')), 'Renommer');
  assert.equal(texteBoutonReglage(action('retirer')), 'Retirer');
  assert.equal(texteBoutonReglage(action('remettre')), 'Remettre');
  assert.equal(texteBoutonReglage(action('fermer_taille')), 'Fermer');
  assert.equal(texteBoutonReglage(action('ouvrir_taille')), 'Ouvrir');
});

test('rubriqueReglage : une rubrique par genre', () => {
  const textes = [
    rubriqueReglage(produit()),
    rubriqueReglage({ genre: 'prix', produitId: 'k', prixDicteCentimes: PRIX_A }),
    rubriqueReglage({ genre: 'taille', cle: 'a/4p', fermer: true }),
    rubriqueReglage({ genre: 'action_produit', produitId: 'k', action: 'retirer', nouveauNom: null, parts: null }),
  ];
  assert.equal(new Set(textes).size, 4);
  for (const t of textes) assert.match(t, /à confirmer/);
});

test('sortieRefusReglage : tout refus a une sortie (écarter, phrase, ou la fenêtre qui le fait corriger)', () => {
  const deja = signaler('ERR_TAILLE_DEJA_DANS_CET_ETAT', { libelle: 'Exemple 4P', fermee: true }, { champ: 'cle' });
  const nonReglable = signaler('ERR_TAILLE_NON_REGLABLE', { produit: 'Exemple 5P', tailles: '4P · 6P' }, { champ: 'cle' });
  const derniere = signaler('ERR_DERNIERE_TAILLE_OUVERTE', { nom: 'Exemple' }, { champ: 'cle' });
  const inconnu = signaler('ERR_PRODUIT_INCONNU', {}, { champ: 'produitId' });
  const prix = signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prixCentimes' });
  assert.equal(sortieRefusReglage(deja), 'ecarter');
  assert.equal(sortieRefusReglage(nonReglable), 'phrase');
  assert.equal(sortieRefusReglage(derniere), 'phrase');
  assert.equal(sortieRefusReglage(inconnu), 'phrase');
  assert.equal(sortieRefusReglage(prix), 'fenetre');
  assert.equal(refusBloqueLOuverture([prix]), false);
  assert.equal(refusBloqueLOuverture([prix, deja]), true);
  assert.equal(refusBloqueLOuverture([]), false);
});

test('issue d’un prix : les montants se comparent en centimes, « 1,6 » et « 1,60 » ne sont pas une correction', () => {
  assert.equal(issuePrix('1,60', '1,6'), 'confirmee');
  assert.equal(issuePrix('1,60', ' 1,60 '), 'confirmee');
  assert.equal(issuePrix('1,60', '1,70'), 'confirmee_corrigee');
  const depart = formSimpleDepuis(produit(), ['Rayon exemple']);
  assert.equal(issueReglage(saisieSimple(depart), saisieSimple({ ...depart, prix: '3,21' })), 'confirmee');
  const g = formGateauDepuis(produit({ type: { valeur: 'tailles_fixes', origine: 'dit' }, prixDicteCentimes: null, tailles: [{ parts: 6, prixDicteCentimes: 300 }] }));
  assert.equal(issueReglage(saisieGateau(g), saisieGateau({ ...g, tailles: [{ parts: 6, prix: '3' }] })), 'confirmee');
});

test('relecture : un type « proposé » non confirmé n’est pas repris, même écrit en session', () => {
  const p = produit({ type: { valeur: 'par_personne', origine: 'propose' }, rayon: { valeur: 'Rayon exemple', origine: 'propose' }, prixDicteCentimes: null });
  const brut = (confirmes: string[]) => JSON.stringify({ demandeId: 3, proposition: p, confirmes });
  const sans = lirePreremplissageReglage(brut([]))!.proposition as Produit;
  assert.equal(sans.type, null);
  assert.equal(sans.rayon, null);
  assert.equal(fenetreProduit(sans), 'simple');
  const avec = lirePreremplissageReglage(brut(['type']))!.proposition as Produit;
  assert.equal(avec.type?.valeur, 'par_personne');
  assert.equal(avec.rayon, null);
});

test('proposition sans type : pas d’exception, relecture refusée', () => {
  const { type: _type, ...sansType } = produit();
  void _type;
  assert.equal(lirePreremplissageReglage(JSON.stringify({ demandeId: 3, proposition: sansType, confirmes: [] })), null);
  assert.doesNotThrow(() => preremplirReglage(fiche(sansType as unknown as PropositionReglage), 3, []));
});

// ---------------------------------------------------------------------------
// Passage depuis une carte « L'ajouter aux produits » (tour de correction 1)
// ---------------------------------------------------------------------------

import { suiteReglage } from './preremplissageReglage.ts';

const NOUVEAU: Produit = produit({ nom: 'Cougnou chocolat' });
const ecrit = (extra: Record<string, unknown> = {}) => JSON.stringify({ demandeId: 7, proposition: NOUVEAU, confirmes: [], ...extra });

test('suiteReglage : fiche de réglage → issue notée et session oubliée (comportement inchangé), abandon : issue sans oubli', () => {
  assert.deepEqual(suiteReglage(null, 'confirmee'), { noter: 'confirmee', oublierSession: true, masquer: null });
  assert.deepEqual(suiteReglage(null, 'confirmee_corrigee'), { noter: 'confirmee_corrigee', oublierSession: true, masquer: null });
  assert.deepEqual(suiteReglage(null, 'abandonnee'), { noter: 'abandonnee', oublierSession: false, masquer: null });
});

test('suiteReglage : carte de suggestion → AUCUNE issue, session gardée ; produit ajouté, la carte (son rang) est masquée', () => {
  assert.deepEqual(suiteReglage(2, 'confirmee'), { noter: null, oublierSession: false, masquer: 2 });
  assert.deepEqual(suiteReglage(0, 'confirmee_corrigee'), { noter: null, oublierSession: false, masquer: 0 });
  assert.deepEqual(suiteReglage(2, 'abandonnee'), { noter: null, oublierSession: false, masquer: null });
});

test('lecture d’un passage de suggestion : rang gardé ; forme stricte (champ libre, rang faux, autre genre → refus)', () => {
  assert.equal(lirePreremplissageReglage(ecrit({ suggestion: 1 }))?.suggestion, 1);
  assert.equal(lirePreremplissageReglage(ecrit())?.suggestion, undefined);
  for (const mauvais of [{ suggestion: -1 }, { suggestion: 1.5 }, { suggestion: '1' }, { suggestion: true }, { suggestion: 1, libre: 'x' }]) {
    assert.equal(lirePreremplissageReglage(ecrit(mauvais)), null, JSON.stringify(mauvais));
  }
  const prix = JSON.stringify({ demandeId: 7, proposition: { genre: 'prix', produitId: 'a', prixDicteCentimes: PRIX_A }, confirmes: [], suggestion: 0 });
  assert.equal(lirePreremplissageReglage(prix), null, 'une carte ne mène qu’à un nouveau produit');
});
