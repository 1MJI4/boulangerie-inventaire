// src/components/assistant/preremplissageReglage.ts
//
// Assistant du manager, étape 4 (18/12/2026) : la fiche de RÉGLAGE (produit, prix,
// action sur un produit ajouté, taille) devient l'ouverture, PRÉREMPLIE, de la bonne
// fenêtre de Réglages → « Produits » (`/commandes/reglages?assistant=1`).
// Propriétaires : `design-ux` (écran) et `commandes-traiteur`. Fonctions pures, testées
// par `node --test`.
//
//  - Aucune règle ici : la proposition vient du domaine (`controlerPropositionReglage`) ;
//    la fenêtre de Réglages rejoue ensuite tous ses contrôles, côté écran et côté
//    serveur, comme si le manager avait tout saisi à la main.
//  - Un champ « proposé » (type, rayon) n'entre que s'il a été DIT ou confirmé sur la fiche.
//  - Un prix dicté est GARDÉ mais reste « à confirmer » : il se valide dans la fenêtre,
//    signée du prénom. Aucun prix ne se saisit sur la fiche.
//  - Aucune écriture ici, aucun prénom : jamais présélectionné par ce module.

import { lirePropositionReglage, type FicheReglage, type PropositionReglage } from '../../domaine/assistantReglages.ts';
import type { Echec } from '../../domaine/resultat.ts';
import type { FormGateau, FormSimple } from '../reglages/formulaireAjout.ts';
import { texteDepuisCentimes } from '../saisie/lecteurs.ts';
import { prixNormalise } from '../reglages/formulaireAjout.ts';

export const CLE_PREREMPLISSAGE_REGLAGE = 'boulangerie:assistant:reglage';

/**
 * `suggestion` : rang de la carte « L'ajouter aux produits » d'où vient le passage (absent pour une fiche de
 * réglage). Dans ce mode `demandeId` est celui du BROUILLON : il ne sert qu'à reconnaître la demande, jamais à
 * noter une issue ni à vider la session de l'assistant (voir `suiteReglage`).
 */
export type PreremplissageReglage = { demandeId: number; proposition: PropositionReglage; confirmes: string[]; suggestion?: number };

export type IssueReglage = 'confirmee' | 'confirmee_corrigee' | 'abandonnee';

/**
 * Que faire à la fin d'un passage vers Réglages ? Fiche de réglage : l'issue est notée, la fiche et la session
 * de l'assistant sont oubliées. Carte de suggestion : le brouillon n'a rien à voir avec ce produit — AUCUNE
 * issue, la session (discussion et fiche Brouillon) est gardée, seul le préremplissage est oublié ; produit
 * ajouté, la carte est masquée pour cette demande (`masquer` = son rang).
 */
export function suiteReglage(suggestion: number | null, issue: IssueReglage): { noter: IssueReglage | null; oublierSession: boolean; masquer: number | null } {
  if (suggestion === null) return { noter: issue, oublierSession: issue !== 'abandonnee', masquer: null };
  return { noter: null, oublierSession: false, masquer: issue === 'abandonnee' ? null : suggestion };
}

/** Clés de confirmation des champs proposés d'un nouveau produit. */
export const CONFIRMATION_TYPE = 'type';
export const CONFIRMATION_RAYON = 'rayon';

type Produit = Extract<PropositionReglage, { genre: 'produit' }>;

/** Valeur d'un champ proposé si elle a été dite, ou confirmée par le manager ; sinon null. */
function retenu<T>(champ: { valeur: T; origine: 'dit' | 'propose' } | null, cle: string, confirmes: readonly string[]) {
  if (!champ) return null;
  return champ.origine === 'dit' || confirmes.includes(cle) ? champ : null;
}

/**
 * Fiche → ce qui part vers Réglages. Champs proposés non confirmés retirés ; prix dictés gardés
 * (la fenêtre les marque « à confirmer »).
 */
export function preremplirReglage(f: FicheReglage, demandeId: number, confirmes: readonly string[]): PreremplissageReglage {
  return { demandeId, proposition: retenirConfirmes(f.proposition, confirmes), confirmes: [...confirmes] };
}

/** Le filtre « proposé non confirmé » : rejoué à l'écriture ET à la relecture (la mémoire de session n'est pas digne de foi). */
export function retenirConfirmes(p: PropositionReglage, confirmes: readonly string[]): PropositionReglage {
  return p.genre === 'produit'
    ? { ...p, type: retenu(p.type, CONFIRMATION_TYPE, confirmes), rayon: retenu(p.rayon, CONFIRMATION_RAYON, confirmes) }
    : p;
}

// ---------------------------------------------------------------------------
// Relecture (mémoire de session → page Réglages)
// ---------------------------------------------------------------------------

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Préremplissage écrit par l'écran Assistant ; illisible, mal formé ou clé inconnue → null (Réglages s'ouvre sans fenêtre). */
export function lirePreremplissageReglage(brut: string | null): PreremplissageReglage | null {
  if (brut === null) return null;
  let v: unknown;
  try {
    v = JSON.parse(brut);
  } catch {
    return null;
  }
  if (!estObjet(v)) return null;
  const cles = Object.keys(v);
  const obligatoires = ['demandeId', 'proposition', 'confirmes'];
  const avecSuggestion = cles.includes('suggestion');
  if (cles.length !== (avecSuggestion ? 4 : 3) || !obligatoires.every((c) => cles.includes(c))) return null;
  const { demandeId, proposition, confirmes, suggestion } = v;
  if (avecSuggestion && (typeof suggestion !== 'number' || !Number.isSafeInteger(suggestion) || suggestion < 0)) return null;
  if (typeof demandeId !== 'number' || !Number.isSafeInteger(demandeId) || demandeId <= 0) return null;
  if (!Array.isArray(confirmes) || !confirmes.every((c) => typeof c === 'string')) return null;
  const lue = lirePropositionReglage(proposition);
  if (!lue.ok) return null;
  // Une suggestion ne mène qu'à un nouveau produit.
  if (avecSuggestion && lue.proposition.genre !== 'produit') return null;
  return {
    demandeId,
    proposition: retenirConfirmes(lue.proposition, confirmes),
    confirmes: [...confirmes],
    ...(avecSuggestion ? { suggestion: suggestion as number } : {}),
  };
}

// ---------------------------------------------------------------------------
// Quelle fenêtre, avec quoi dedans
// ---------------------------------------------------------------------------

/**
 * Fenêtre d'ajout à ouvrir. Le TYPE dit (ou confirmé) décide ; sans type, ce qui a été dit :
 * des tailles ou un prix par personne → gâteau, sinon produit simple. Ce n'est qu'une
 * ouverture : le manager peut fermer et prendre « + Gâteau » ou « + Produit simple » à côté.
 */
export function fenetreProduit(p: Produit): 'simple' | 'gateau' {
  if (p.type !== null) return p.type.valeur === 'simple' ? 'simple' : 'gateau';
  return p.tailles.length > 0 || p.prixParPersonneDicteCentimes !== null || p.minimum !== null ? 'gateau' : 'simple';
}

/** Formulaire « Produit simple » prérempli. Un rayon hors de la liste des rayons n'est pas posé. */
export function formSimpleDepuis(p: Produit, rayons: readonly string[]): FormSimple {
  const rayon = p.rayon?.valeur ?? null;
  return {
    nom: p.nom.trim(),
    rayon: rayon !== null && rayons.includes(rayon) ? rayon : null,
    prix: p.prixDicteCentimes === null ? '' : texteDepuisCentimes(p.prixDicteCentimes),
    enGrille: false,
  };
}

/**
 * Formulaire « Gâteau » prérempli. Rien n'est corrigé en silence : une taille non standard,
 * ou un minimum avec des tailles fixes, est refusé par la fenêtre avec sa sortie en un geste.
 */
export function formGateauDepuis(p: Produit): FormGateau {
  const parTypeDit = p.type !== null && (p.type.valeur === 'par_personne' || p.type.valeur === 'tailles_puis_par_personne');
  const parPersonne = p.type !== null ? parTypeDit : p.prixParPersonneDicteCentimes !== null || p.minimum !== null;
  return {
    nom: p.nom.trim(),
    tailles: [...p.tailles]
      .sort((a, b) => a.parts - b.parts)
      .map((t) => ({ parts: t.parts, prix: t.prixDicteCentimes === null ? '' : texteDepuisCentimes(t.prixDicteCentimes) })),
    parPersonne,
    prixPar: p.prixParPersonneDicteCentimes === null ? '' : texteDepuisCentimes(p.prixParPersonneDicteCentimes),
    minimum: p.minimum === null ? '' : String(p.minimum),
  };
}

/** Prix dicté d'un changement de prix, au format du champ de la fenêtre (« 1,60 »). */
export function textePrixDicte(centimes: number): string {
  return texteDepuisCentimes(centimes);
}

// ---------------------------------------------------------------------------
// Issue notée à l'enregistrement
// ---------------------------------------------------------------------------

/** Ce qui compte comme « prérempli » d'un produit simple (le choix « grille de départ » n'est jamais proposé par l'assistant). */
export function saisieSimple(f: FormSimple): unknown {
  return { nom: f.nom.trim(), rayon: f.rayon, prix: prixNormalise(f.prix) };
}

export function saisieGateau(f: FormGateau): unknown {
  return {
    nom: f.nom.trim(),
    tailles: f.tailles.map((t) => ({ parts: t.parts, prix: prixNormalise(t.prix) })),
    parPersonne: f.parPersonne,
    prixPar: prixNormalise(f.prixPar),
    minimum: f.minimum.trim(),
  };
}

/** `confirmee` si rien de prérempli n'a changé, sinon `confirmee_corrigee` (aucune valeur n'est notée). */
/** Issue d'un changement de prix : les montants se comparent en centimes (« 1,6 » = « 1,60 »). */
export function issuePrix(depart: string, saisi: string): 'confirmee' | 'confirmee_corrigee' {
  return issueReglage(prixNormalise(depart), prixNormalise(saisi));
}

export function issueReglage(depart: unknown, final: unknown): 'confirmee' | 'confirmee_corrigee' {
  return JSON.stringify(depart) === JSON.stringify(final) ? 'confirmee' : 'confirmee_corrigee';
}

// ---------------------------------------------------------------------------
// Textes de la fiche
// ---------------------------------------------------------------------------

/** Texte du bouton de la fiche (écrit par l'application, jamais par l'IA). */
export function texteBoutonReglage(p: PropositionReglage): string {
  switch (p.genre) {
    case 'produit':
      return 'Ouvrir la fiche produit';
    case 'prix':
      return 'Changer le prix';
    case 'taille':
      return p.fermer ? 'Fermer' : 'Ouvrir';
    case 'action_produit':
      switch (p.action) {
        case 'renommer':
          return 'Renommer';
        case 'retirer':
          return 'Retirer';
        case 'remettre':
          return 'Remettre';
        case 'fermer_taille':
          return 'Fermer';
        case 'ouvrir_taille':
          return 'Ouvrir';
      }
  }
}

/** Petit titre au-dessus du titre de la fiche : de quoi il s'agit, au premier coup d'œil. */
export function rubriqueReglage(p: PropositionReglage): string {
  switch (p.genre) {
    case 'produit':
      return 'Nouveau produit — à confirmer';
    case 'prix':
      return 'Changement de prix — à confirmer';
    case 'taille':
      return 'Taille de gâteau — à confirmer';
    case 'action_produit':
      return 'Produit ajouté — à confirmer';
  }
}

export type SortieRefusReglage = 'ecarter' | 'phrase' | 'fenetre';

/**
 * La sortie d'un refus montré sur la fiche (tout blocage porte sa sortie) :
 *  - `ecarter` : rien à faire, c'est déjà dans cet état → « Écarter la fiche » ;
 *  - `phrase` : la fenêtre ne pourrait pas aboutir (taille ou produit introuvable, dernière taille
 *    ouverte) → « Corriger par une phrase » ;
 *  - `fenetre` : un champ rempli que la fenêtre de Réglages fait corriger, avec sa propre sortie.
 */
export function sortieRefusReglage(e: Echec): SortieRefusReglage {
  if (e.code === 'ERR_TAILLE_DEJA_DANS_CET_ETAT') return 'ecarter';
  if (e.code === 'ERR_TAILLE_NON_REGLABLE' || e.code === 'ERR_DERNIERE_TAILLE_OUVERTE' || e.code === 'ERR_PRODUIT_INCONNU') return 'phrase';
  return 'fenetre';
}

/** Vrai si un refus empêche d'ouvrir la fenêtre (le bouton principal est alors remplacé par la sortie du refus). */
export function refusBloqueLOuverture(refus: readonly Echec[]): boolean {
  return refus.some((e) => sortieRefusReglage(e) !== 'fenetre');
}
