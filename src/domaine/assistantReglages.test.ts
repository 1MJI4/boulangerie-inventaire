// node --test src/domaine/assistantReglages.test.ts
//
// Assistant du manager, étape 4 (18/12/2026) : propositions de réglage (produit,
// prix, action sur un produit ajouté, taille). Données réelles : le tarif (data/),
// les correspondances du comptoir et les tailles fermées d'origine. Aucun prix
// écrit ici : ils viennent du tarif ou d'un écart nommé.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../catalogue/correspondancesComptoir.ts';
import { TAILLES_INTERDITES } from './constantes.ts';
import { formaterEuros } from './argent.ts';
import {
  TYPES_PRODUIT_PROPOSE,
  controlerPropositionReglage,
  lirePropositionReglage,
  suggestionsAjout,
  type ContexteReglage,
  type GateauReglableVue,
  type PropositionReglage,
} from './assistantReglages.ts';
import { LONGUEUR_MAX_NOM, PRIX_MAX_CENTIMES } from './ajoutProduit.ts';
import type { FicheBrouillon } from './assistant.ts';
import { typographier } from './messages.ts';
import { etatsDOrigine, gateauxReglables, type EtatTaille } from './taillesReglables.ts';
import type { FicheTarifee } from './types.ts';

const DATE = '2026-12-18';
const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);
const UN_DE_PLUS = 1;

function fiche(cle: string): FicheTarifee | null {
  const produit = api.getProduit(cle);
  const prix = api.getPrix(cle, DATE);
  return produit.ok && prix.ok ? { produit: produit.donnees, prix: prix.donnees } : null;
}
const CROISSANT = api.listerParCategorie(DATE).flatMap((r) => r.produits).find((x) => x.produit.produit === 'Croissant')!.produit.id;
const KILO = api.listerParCategorie(DATE).flatMap((r) => r.produits).find((x) => x.prix.basePrix === 'kg')!.produit.id;
const F4 = 'gateaux-et-tartes/fraisier/4p';
const F6 = 'gateaux-et-tartes/fraisier/6p';
const F8 = 'gateaux-et-tartes/fraisier/8p';

/** Gâteaux réglables avec libellés lus au tarif, à la lettre (comme `lireGateauxReglables`). */
function gateaux(etats: readonly EtatTaille[] = etatsDOrigine(TAILLES_INTERDITES)): GateauReglableVue[] {
  const libelle = (cle: string): string => {
    const f = fiche(cle);
    if (f === null) throw new Error(`clé absente du tarif : ${cle}`);
    return f.produit.sousCategorie ? `${f.produit.produit} ${f.produit.sousCategorie}` : f.produit.produit;
  };
  return gateauxReglables(CORRESPONDANCES_COMPTOIR, TAILLES_INTERDITES, etats).map((g) => {
    const nomGateau = g.gout ?? libelle(g.surCommande);
    return {
      ...g,
      libelle: nomGateau,
      tailles: g.tailles.map((t) => ({
        ...t,
        libelle: t.partsMin !== null ? `${nomGateau} ${t.parts}P` : libelle(t.cle),
        prixCentimes: null,
      })),
    };
  });
}

function contexte(sur: Partial<ContexteReglage> = {}): ContexteReglage {
  return {
    rayons: ['Boulangerie', 'Viennoiserie'],
    taillesStandard: [4, 6, 8, 10, 15, 20],
    rayonGateauxComptoir: 'Gâteaux et tartes',
    rayonGateauxSurCommande: 'Gâteaux sur commande',
    doublon: () => null,
    nomUtilisable: (n) => /[a-z0-9]/i.test(n),
    gateaux: gateaux(),
    ficheDe: fiche,
    ajoutes: new Set<string>(),
    ...sur,
  };
}

const produit = (sur: Record<string, unknown> = {}): Record<string, unknown> => ({
  genre: 'produit',
  nom: 'Cookie',
  type: { valeur: 'simple', origine: 'dit' },
  rayon: { valeur: 'Boulangerie', origine: 'dit' },
  prixDicteCentimes: null,
  tailles: [],
  prixParPersonneDicteCentimes: null,
  minimum: null,
  ...sur,
});

function lue(brut: unknown): PropositionReglage {
  const r = lirePropositionReglage(brut);
  assert.ok(r.ok, r.ok ? '' : r.raisons.join(' | '));
  return r.proposition;
}

// --- relecture --------------------------------------------------------------

test('les quatre types de produit proposés', () => {
  assert.deepEqual([...TYPES_PRODUIT_PROPOSE], ['simple', 'tailles_fixes', 'tailles_puis_par_personne', 'par_personne']);
});

test('lire : un champ inconnu est une raison, jamais ignoré', () => {
  const r = lirePropositionReglage({ genre: 'taille', cle: F4, fermer: false, reduction: 1 });
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.raisons.some((x) => x.includes('reduction') && x.includes('inconnu')));
});

test('lire : un champ manquant est une raison', () => {
  const r = lirePropositionReglage({ genre: 'taille', cle: F4 });
  assert.ok(!r.ok && r.raisons.some((x) => x.includes('fermer')));
});

test('lire : un genre inconnu est refusé', () => {
  assert.equal(lirePropositionReglage({ genre: 'supprimer' }).ok, false);
  assert.equal(lirePropositionReglage(null).ok, false);
});

test('lire : un prix non entier, nul, négatif ou absent est refusé (prix et produit)', () => {
  for (const mauvais of [0.5, 0, -UN_DE_PLUS, '12', null]) {
    assert.equal(lirePropositionReglage({ genre: 'prix', produitId: CROISSANT, prixDicteCentimes: mauvais }).ok, false, String(mauvais));
  }
  assert.equal(lirePropositionReglage(produit({ prixDicteCentimes: 0.5 })).ok, false);
});

test('lire : renommer sans nouveau nom, retirer avec un nom, fermer_taille sans parts → raisons', () => {
  const base = { genre: 'action_produit', produitId: 'x', action: 'renommer', nouveauNom: null, parts: null };
  assert.equal(lirePropositionReglage(base).ok, false);
  assert.equal(lirePropositionReglage({ ...base, action: 'retirer', nouveauNom: 'Autre' }).ok, false);
  assert.equal(lirePropositionReglage({ ...base, action: 'fermer_taille' }).ok, false);
  assert.equal(lirePropositionReglage({ ...base, action: 'retirer', parts: 6 }).ok, false);
});

test('lire : type incohérent avec les champs (simple avec tailles, par_personne avec tailles, prix sur un gâteau)', () => {
  const t = [{ parts: 6, prixDicteCentimes: null }];
  assert.equal(lirePropositionReglage(produit({ tailles: t })).ok, false);
  assert.equal(lirePropositionReglage(produit({ type: { valeur: 'par_personne', origine: 'dit' }, tailles: t })).ok, false);
  assert.equal(lirePropositionReglage(produit({ type: { valeur: 'tailles_fixes', origine: 'dit' }, tailles: t, prixDicteCentimes: UN_DE_PLUS })).ok, false);
});

// --- taille ----------------------------------------------------------------

test('fiche taille : Fraisier 4P, ouvrir → aucun refus, titre exact', () => {
  const f = controlerPropositionReglage(lue({ genre: 'taille', cle: F4, fermer: false }), contexte());
  assert.deepEqual(f.refus, []);
  assert.equal(f.titre, typographier('Fraisier 4P : fermée → ouverte, tout de suite'));
  assert.deepEqual(f.aCompleter, []);
});

test('fiche taille : fermer une taille déjà fermée → ERR_TAILLE_DEJA_DANS_CET_ETAT', () => {
  const f = controlerPropositionReglage(lue({ genre: 'taille', cle: F4, fermer: true }), contexte());
  assert.deepEqual(f.refus.map((r) => r.code), ['ERR_TAILLE_DEJA_DANS_CET_ETAT']);
});

test('fiche taille : fermer la dernière taille ouverte → ERR_DERNIERE_TAILLE_OUVERTE ; le prénom n’est jamais jugé', () => {
  const f = controlerPropositionReglage(lue({ genre: 'taille', cle: F8, fermer: true }), contexte({
    gateaux: gateaux([...etatsDOrigine(TAILLES_INTERDITES), { cle: F6, partsMin: null, fermee: true }]),
  }));
  assert.deepEqual(f.refus.map((r) => r.code), ['ERR_DERNIERE_TAILLE_OUVERTE']);
  assert.ok(f.refus.every((r) => r.champ !== 'par'));
});

test('fiche taille : clé hors des gâteaux réglables → ERR_TAILLE_NON_REGLABLE', () => {
  const f = controlerPropositionReglage(lue({ genre: 'taille', cle: CROISSANT, fermer: true }), contexte());
  assert.deepEqual(f.refus.map((r) => r.code), ['ERR_TAILLE_NON_REGLABLE']);
});

// --- prix ------------------------------------------------------------------

test('fiche prix : l’ancien prix est lu par ficheDe, le nouveau formaté, « à confirmer »', () => {
  const ancien = fiche(CROISSANT)!.prix.prixCentimes;
  const dicte = ancien + UN_DE_PLUS;
  const f = controlerPropositionReglage(lue({ genre: 'prix', produitId: CROISSANT, prixDicteCentimes: dicte }), contexte());
  assert.deepEqual(f.refus, []);
  assert.equal(f.titre, typographier(`Croissant : ${formaterEuros(ancien)} → ${formaterEuros(dicte)} dès demain`));
  const nouveau = f.lignes.find((l) => l.libelle === 'Nouveau prix');
  assert.equal(nouveau?.valeur, typographier(formaterEuros(dicte)));
  assert.equal(nouveau?.aConfirmer, true);
  assert.equal(f.lignes.find((l) => l.libelle === 'Prix actuel')?.aConfirmer, false);
});

test('fiche prix : un produit au kilo garde son unité (prix au kilo)', () => {
  const f = controlerPropositionReglage(lue({ genre: 'prix', produitId: KILO, prixDicteCentimes: fiche(KILO)!.prix.prixCentimes }), contexte());
  assert.match(f.lignes.find((l) => l.libelle === 'Prix actuel')!.valeur, /\/ kg$/);
});

test('fiche prix : produit inconnu → ERR_PRODUIT_INCONNU, prix hors limite → ERR_PRIX_INVALIDE', () => {
  assert.deepEqual(
    controlerPropositionReglage(lue({ genre: 'prix', produitId: 'rayon/inconnu', prixDicteCentimes: UN_DE_PLUS }), contexte()).refus.map((r) => r.code),
    ['ERR_PRODUIT_INCONNU'],
  );
  const trop = controlerPropositionReglage({ genre: 'prix', produitId: CROISSANT, prixDicteCentimes: PRIX_MAX_CENTIMES + UN_DE_PLUS }, contexte());
  assert.deepEqual(trop.refus.map((r) => r.code), ['ERR_PRIX_INVALIDE']);
});

// --- produit ---------------------------------------------------------------

test('fiche produit : sans rayon → « rayon » à compléter, sans refus', () => {
  const f = controlerPropositionReglage(lue(produit({ rayon: null, prixDicteCentimes: UN_DE_PLUS })), contexte());
  assert.ok(f.aCompleter.includes('rayon'));
  assert.deepEqual(f.refus, []);
});

test('fiche produit : sans prix → « prix » à compléter, mais un nom déjà au tarif est refusé', () => {
  const f = controlerPropositionReglage(lue(produit()), contexte());
  assert.ok(f.aCompleter.includes('prix'));
  assert.deepEqual(f.refus, []);
  const doublon = controlerPropositionReglage(lue(produit()), contexte({ doublon: () => 'actif' }));
  assert.deepEqual(doublon.refus.map((r) => r.code), ['ERR_PRODUIT_DEJA_AU_TARIF']);
});

test('fiche produit : rayon hors des rayons permis → jamais montré, « rayon » à compléter', () => {
  const f = controlerPropositionReglage(lue(produit({ rayon: { valeur: 'Quincaillerie', origine: 'dit' }, prixDicteCentimes: UN_DE_PLUS })), contexte());
  assert.ok(f.aCompleter.includes('rayon'));
  assert.ok(!f.lignes.some((l) => l.libelle === 'Rayon' || l.valeur.includes('Quincaillerie')));
  const gateau = controlerPropositionReglage(lue(produit({ type: { valeur: 'par_personne', origine: 'dit' }, rayon: { valeur: 'Quincaillerie', origine: 'dit' } })), contexte());
  assert.ok(!gateau.lignes.some((l) => l.libelle === 'Rayon'));
});

test('lire : un nom, un nouveau nom ou un rayon plus long que la limite du domaine est une raison citant cette limite', () => {
  const long = 'x'.repeat(LONGUEUR_MAX_NOM + UN_DE_PLUS);
  for (const brut of [
    produit({ nom: long }),
    produit({ rayon: { valeur: long, origine: 'dit' } }),
    { genre: 'action_produit', produitId: 'x', action: 'renommer', nouveauNom: long, parts: null },
  ]) {
    const r = lirePropositionReglage(brut);
    assert.ok(!r.ok && r.raisons.some((x) => x.includes(`${LONGUEUR_MAX_NOM} caractères`)), JSON.stringify(r));
  }
});

test('fiche taille : déjà dans l’état demandé → « déjà fermée » / « déjà ouverte »', () => {
  const f = controlerPropositionReglage(lue({ genre: 'taille', cle: F4, fermer: true }), contexte());
  assert.equal(f.titre, typographier('Fraisier 4P : déjà fermée'));
  const o = controlerPropositionReglage(lue({ genre: 'taille', cle: F6, fermer: false }), contexte());
  assert.equal(o.titre, typographier('Fraisier 6P : déjà ouverte'));
});

test('fiche action : remettre en vente un produit ajouté', () => {
  const f = controlerPropositionReglage(
    lue({ genre: 'action_produit', produitId: CROISSANT, action: 'remettre', nouveauNom: null, parts: null }),
    contexte({ ajoutes: new Set([CROISSANT]) }),
  );
  assert.deepEqual(f.refus, []);
  assert.equal(f.titre, typographier('Croissant : remettre en vente'));
});

test('fiche produit : « propose » → ligne à confirmer ; le prix dicté l’est toujours', () => {
  const f = controlerPropositionReglage(
    lue(produit({ type: { valeur: 'simple', origine: 'propose' }, prixDicteCentimes: UN_DE_PLUS })),
    contexte(),
  );
  assert.equal(f.lignes.find((l) => l.libelle === 'Type')?.aConfirmer, true);
  assert.equal(f.lignes.find((l) => l.libelle === 'Rayon')?.aConfirmer, false);
  assert.equal(f.lignes.find((l) => l.libelle === 'Prix')?.aConfirmer, true);
});

test('fiche gâteau : taille non standard refusée, tailles fixes + minimum refusés, prix par personne manquant à compléter', () => {
  const tailles = (parts: number) => [{ parts, prixDicteCentimes: UN_DE_PLUS }];
  const hors = controlerPropositionReglage(
    lue(produit({ type: { valeur: 'tailles_fixes', origine: 'dit' }, rayon: null, tailles: tailles(7) })),
    contexte(),
  );
  assert.deepEqual(hors.refus.map((r) => r.code), ['ERR_TAILLE_AJOUT_NON_STANDARD']);
  const mixte = controlerPropositionReglage(
    lue(produit({
      type: { valeur: 'tailles_puis_par_personne', origine: 'dit' },
      tailles: tailles(6),
      prixParPersonneDicteCentimes: UN_DE_PLUS,
      minimum: 20,
    })),
    contexte(),
  );
  assert.deepEqual(mixte.refus.map((r) => r.code), ['ERR_MINIMUM_AVEC_TAILLES_FIXES']);
  const sans = controlerPropositionReglage(lue(produit({ type: { valeur: 'par_personne', origine: 'dit' } })), contexte());
  assert.ok(sans.aCompleter.includes('prix par personne'));
  assert.deepEqual(sans.refus, []);
});

// --- action sur un produit ajouté -------------------------------------------

test('fiche action : renommer un produit ajouté ; nom vide refusé ; produit non ajouté refusé', () => {
  const ctx = contexte({ ajoutes: new Set([CROISSANT]) });
  const ok = controlerPropositionReglage(
    lue({ genre: 'action_produit', produitId: CROISSANT, action: 'renommer', nouveauNom: 'Autre nom', parts: null }),
    ctx,
  );
  assert.deepEqual(ok.refus, []);
  assert.equal(ok.titre, typographier('Croissant : renommer en « Autre nom »'));
  const importe = controlerPropositionReglage(
    lue({ genre: 'action_produit', produitId: CROISSANT, action: 'retirer', nouveauNom: null, parts: null }),
    contexte(),
  );
  assert.deepEqual(importe.refus.map((r) => r.code), ['ERR_PRODUIT_INCONNU']);
});

test('fiche action : fermer_taille garde ses parts ; rien d’écrit', () => {
  const f = controlerPropositionReglage(
    lue({ genre: 'action_produit', produitId: CROISSANT, action: 'fermer_taille', nouveauNom: null, parts: 6 }),
    contexte({ ajoutes: new Set([CROISSANT]) }),
  );
  assert.equal(f.titre, typographier('Croissant : fermer la taille 6P'));
  assert.deepEqual(f.refus, []);
});

// ---------------------------------------------------------------------------
// Suggestion « L'ajouter aux produits » (étape 4, tâche 8)
// ---------------------------------------------------------------------------

type LigneEssai = { type: 'catalogue' | 'libre'; libelle: string; unite?: { valeur: string; origine: 'dit' | 'propose' } | null; prixDicteCentimes?: number | null; gateau?: { valeur: boolean; origine: 'dit' | 'propose' } | null };
const ficheAvec = (...lignes: LigneEssai[]): FicheBrouillon =>
  ({ lignes: lignes.map((l) => ({ prixDicteCentimes: null, gateau: null, unite: null, ...l })), aCompleter: [], blocages: [] }) as unknown as FicheBrouillon;
const toutInconnu = () => true;
const aucunProche = () => null;
const SUGGERE_UN_PRIX = 1;

test('suggestionsAjout : une ligne libre au nom inconnu donne une suggestion (libellé, prix dicté, gâteau)', () => {
  const f = ficheAvec({ type: 'libre', libelle: 'Cougnou chocolat', unite: { valeur: 'pièces', origine: 'dit' }, prixDicteCentimes: SUGGERE_UN_PRIX, gateau: { valeur: false, origine: 'propose' } });
  assert.deepEqual(suggestionsAjout(f, toutInconnu, aucunProche), [
    { libelle: 'Cougnou chocolat', prixDicteCentimes: SUGGERE_UN_PRIX, gateau: false, nomProche: null },
  ]);
});

test('suggestionsAjout : prix et gâteau non dits restent null (jamais devinés)', () => {
  const [s] = suggestionsAjout(ficheAvec({ type: 'libre', libelle: 'Cougnou chocolat' }), toutInconnu, aucunProche);
  assert.equal(s.prixDicteCentimes, null);
  assert.equal(s.gateau, null);
});

test('suggestionsAjout : un nom déjà au tarif (jugé par nomUtilisable) ne donne rien', () => {
  const f = ficheAvec({ type: 'libre', libelle: 'COUGNOU Chocolat' });
  assert.deepEqual(suggestionsAjout(f, (n) => n !== 'COUGNOU Chocolat', aucunProche), []);
});

test('suggestionsAjout : les lignes du catalogue ne donnent rien, seules les lignes libres comptent', () => {
  assert.deepEqual(suggestionsAjout(ficheAvec({ type: 'catalogue', libelle: 'Croissant' }), toutInconnu, aucunProche), []);
});

test('suggestionsAjout : le nom proche existant est rendu tel que le donne la fonction', () => {
  const [s] = suggestionsAjout(ficheAvec({ type: 'libre', libelle: 'Cougnou chocolat' }), toutInconnu, (n) => (n === 'Cougnou chocolat' ? 'Cougnou' : null));
  assert.equal(s.nomProche, 'Cougnou');
});

test('suggestionsAjout : au plus 3, une seule pour un même libellé (casse et espaces ignorés)', () => {
  const f = ficheAvec(
    ...['A1', 'a1 ', 'B2', 'C3', 'D4', 'E5'].map((libelle) => ({ type: 'libre' as const, libelle })),
  );
  assert.deepEqual(suggestionsAjout(f, toutInconnu, aucunProche).map((s) => s.libelle), ['A1', 'B2', 'C3']);
});

test('suggestionsAjout : un libellé de plus de 60 caractères ou vide ne donne rien (il ne deviendrait jamais un nom)', () => {
  const f = ficheAvec({ type: 'libre', libelle: 'x'.repeat(LONGUEUR_MAX_NOM + UN_DE_PLUS) }, { type: 'libre', libelle: '   ' });
  assert.deepEqual(suggestionsAjout(f, toutInconnu, aucunProche), []);
  const juste = suggestionsAjout(ficheAvec({ type: 'libre', libelle: 'y'.repeat(LONGUEUR_MAX_NOM) }), toutInconnu, aucunProche);
  assert.equal(juste.length, 1);
});

test('suggestionsAjout : le prix dicté n\'est repris que si l\'unité de la ligne est la pièce (personnes, parts, sans unité : aucun prix)', () => {
  const prix = (unite: LigneEssai['unite']) =>
    suggestionsAjout(ficheAvec({ type: 'libre', libelle: 'Cougnou chocolat', unite, prixDicteCentimes: SUGGERE_UN_PRIX }), toutInconnu, aucunProche)[0].prixDicteCentimes;
  assert.equal(prix({ valeur: 'pièces', origine: 'propose' }), SUGGERE_UN_PRIX);
  assert.equal(prix({ valeur: 'Pièces', origine: 'dit' }), SUGGERE_UN_PRIX);
  assert.equal(prix({ valeur: 'personnes', origine: 'dit' }), null);
  assert.equal(prix({ valeur: 'parts', origine: 'dit' }), null);
  assert.equal(prix(null), null);
});
