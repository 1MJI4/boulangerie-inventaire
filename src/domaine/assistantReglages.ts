// src/domaine/assistantReglages.ts
//
// Assistant du manager, étape 4 (18/12/2026) : les PROPOSITIONS DE RÉGLAGE —
// ajouter un produit, changer un prix, agir sur un produit ajouté, ouvrir ou
// fermer une taille de gâteau. Suite de `assistant.ts` (brouillons de commande) :
// mêmes principes.
// Propriétaires : agents `regles-metier` (règles) et `architecture` (structure).
// Fonctions pures : le tarif, les rayons et l'état des tailles arrivent par
// `ContexteReglage`.
//
// L'IA n'a aucun droit d'écriture : elle PROPOSE, ce module
//  1. relit (`lirePropositionReglage`) — objet strict, une valeur fausse est une
//     RAISON rendue à l'IA, jamais corrigée en silence ;
//  2. contrôle (`controlerPropositionReglage`) en rejouant les validateurs du
//     domaine (`validerProduitSimple`, `validerGateauAjoute`, `validerPrixAjout`,
//     `validerNomAjout`, `validerChangementTaille`) : aucune règle n'est recopiée.
//     Seuls les refus qui portent sur ce qui est REMPLI sont montrés ; le reste va
//     dans « à compléter » (l'écran Réglages l'exigera, comme aujourd'hui).
//
// Niveau : les refus montrés sont ceux du domaine (BLOQUANTS à l'écran Réglages,
// avec leur sortie) ; sur la fiche ils n'empêchent pas « Ouvrir les réglages ».
// Les textes vus par le manager (titre, lignes) sont écrits ICI, jamais par l'IA ;
// seuls un nom de produit et un nouveau nom, dictés par le manager, sont repris
// tels quels, comme des données. Les prix sont des centimes entiers, formatés par
// `formaterEuros` ; un prix dicté est toujours montré « à confirmer ».
//
// N'interdit pas : une fiche sans rayon, sans prix ou sans taille (elle sort quand
// même, les champs vides sont « à compléter »).

import { formaterEuros } from './argent.ts';
import { LECTEURS, type ChampPropose, type FicheBrouillon, type Lecteur, type ResumeDemande } from './assistant.ts';
import {
  LONGUEUR_MAX_NOM,
  PRIX_MAX_CENTIMES,
  validerGateauAjoute,
  validerNomAjout,
  validerPrixAjout,
  validerProduitSimple,
  type ContexteAjout,
} from './ajoutProduit.ts';
import { UNITES_LIBRES_PROPOSEES } from './commande.ts';
import { libelleProduitFiche } from './libelles.ts';
import { signaler, typographier } from './messages.ts';
import type { Echec } from './resultat.ts';
import { validerChangementTaille, type GateauReglable, type TailleReglable } from './taillesReglables.ts';
import type { FicheTarifee } from './types.ts';

const { cles, texte, texteRequis, entierPositif, champPropose } = LECTEURS;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const TYPES_PRODUIT_PROPOSE = ['simple', 'tailles_fixes', 'tailles_puis_par_personne', 'par_personne'] as const;
export type TypeProduitPropose = (typeof TYPES_PRODUIT_PROPOSE)[number];

export const ACTIONS_PRODUIT = ['renommer', 'retirer', 'remettre', 'fermer_taille', 'ouvrir_taille'] as const;
export type ActionProduit = (typeof ACTIONS_PRODUIT)[number];

export type PropositionReglage =
  | {
      genre: 'produit';
      nom: string;
      type: ChampPropose<TypeProduitPropose>;
      rayon: ChampPropose<string>;
      prixDicteCentimes: number | null;
      tailles: { parts: number; prixDicteCentimes: number | null }[];
      prixParPersonneDicteCentimes: number | null;
      minimum: number | null;
    }
  | { genre: 'prix'; produitId: string; prixDicteCentimes: number }
  | { genre: 'action_produit'; produitId: string; action: ActionProduit; nouveauNom: string | null; parts: number | null }
  | { genre: 'taille'; cle: string; fermer: boolean };

export type FicheReglage = {
  proposition: PropositionReglage;
  titre: string;
  lignes: { libelle: string; valeur: string; aConfirmer: boolean }[];
  refus: Echec[];
  aCompleter: string[];
};

/**
 * Gâteaux réglables avec les libellés du tarif à la lettre (LOI 5). Même forme
 * que `GateauReglableVue` de `src/catalogue/taillesBase.ts` : redéclarée ici
 * parce que le domaine n'importe pas le catalogue (invariant DEP).
 */
export type TailleReglableVue = TailleReglable & { libelle: string; prixCentimes: number | null };
export type GateauReglableVue = Omit<GateauReglable, 'tailles'> & { libelle: string; tailles: TailleReglableVue[] };

/**
 * Tout ce que le contrôle lit : les règles d'ajout (rayons, tailles standard,
 * doublons, noms) + le tarif en vigueur et l'état des tailles. `ajoutes` : clés
 * des produits ajoutés par le manager (R77), les seuls qu'on peut renommer ou retirer.
 */
export type ContexteReglage = ContexteAjout & {
  gateaux: readonly GateauReglableVue[];
  ficheDe: (id: string) => FicheTarifee | null;
  ajoutes: ReadonlySet<string>;
};

// ---------------------------------------------------------------------------
// Relecture de la sortie de l'IA
// ---------------------------------------------------------------------------

/** Longueurs et nombres maximaux (réglages nommés). */
const LONGUEUR_CLE = 200;
const TAILLES_MAX = 8;

const CLES_PAR_GENRE = {
  produit: ['genre', 'nom', 'type', 'rayon', 'prixDicteCentimes', 'tailles', 'prixParPersonneDicteCentimes', 'minimum'],
  prix: ['genre', 'produitId', 'prixDicteCentimes'],
  action_produit: ['genre', 'produitId', 'action', 'nouveauNom', 'parts'],
  taille: ['genre', 'cle', 'fermer'],
} as const;

function lireTailles(l: Lecteur, v: unknown): { parts: number; prixDicteCentimes: number | null }[] {
  if (!Array.isArray(v) || v.length > TAILLES_MAX) {
    l.raisons.push(`tailles : une liste de ${TAILLES_MAX} tailles au plus ([] si aucune).`);
    return [];
  }
  const sortie: { parts: number; prixDicteCentimes: number | null }[] = [];
  v.forEach((t, i) => {
    if (!cles(l, `tailles[${i}]`, t, ['parts', 'prixDicteCentimes'])) return;
    const parts = entierPositif(l, `tailles[${i}].parts`, t.parts);
    if (parts === null) {
      if (t.parts === null) l.raisons.push(`tailles[${i}].parts : obligatoire.`);
      return;
    }
    sortie.push({ parts, prixDicteCentimes: entierPositif(l, `tailles[${i}].prixDicteCentimes`, t.prixDicteCentimes) });
  });
  return sortie;
}

function lireProduit(l: Lecteur, b: Record<string, unknown>): PropositionReglage | null {
  const nom = texteRequis(l, 'nom', b.nom, LONGUEUR_MAX_NOM);
  const type = champPropose<TypeProduitPropose>(l, 'type', b.type, (x) => {
    const t = TYPES_PRODUIT_PROPOSE.find((y) => y === x);
    if (t === undefined) l.raisons.push(`type.valeur : un de ${TYPES_PRODUIT_PROPOSE.join(', ')}.`);
    return t ?? null;
  });
  const rayon = champPropose<string>(l, 'rayon', b.rayon, (x) => texte(l, 'rayon.valeur', x, LONGUEUR_MAX_NOM));
  const prixDicteCentimes = entierPositif(l, 'prixDicteCentimes', b.prixDicteCentimes);
  const tailles = lireTailles(l, b.tailles);
  const prixParPersonneDicteCentimes = entierPositif(l, 'prixParPersonneDicteCentimes', b.prixParPersonneDicteCentimes);
  const minimum = entierPositif(l, 'minimum', b.minimum);

  // Cohérence du type : chaque champ n'a de sens que pour certains types (rien n'est ignoré en silence).
  const t = type?.valeur ?? null;
  const aDesTailles = tailles.length > 0;
  const aUnParPersonne = prixParPersonneDicteCentimes !== null || minimum !== null;
  if (t === 'simple') {
    if (aDesTailles || aUnParPersonne) l.raisons.push('type « simple » : tailles doit être [], prixParPersonneDicteCentimes et minimum null.');
  } else {
    if ((t !== null || aDesTailles || aUnParPersonne) && prixDicteCentimes !== null) {
      l.raisons.push('prixDicteCentimes : réservé au type « simple » (un gâteau a des tailles ou un prix par personne).');
    }
    if (t === 'tailles_fixes' && aUnParPersonne) l.raisons.push('type « tailles_fixes » : prixParPersonneDicteCentimes et minimum doivent être null.');
    if (t === 'par_personne' && aDesTailles) l.raisons.push('type « par_personne » : tailles doit être [].');
  }
  return l.raisons.length > 0 ? null : { genre: 'produit', nom, type, rayon, prixDicteCentimes, tailles, prixParPersonneDicteCentimes, minimum };
}

/**
 * Revalidation de la sortie de l'IA pour une proposition de réglage. `brut` porte
 * `genre` (ajouté par l'outil qui l'a reçue). `raisons` : phrases courtes rendues
 * à l'IA, jamais montrées au manager. Aucune correction silencieuse.
 */
export function lirePropositionReglage(
  brut: unknown,
): { ok: true; proposition: PropositionReglage } | { ok: false; raisons: string[] } {
  const l: Lecteur = { raisons: [] };
  const genre = typeof brut === 'object' && brut !== null ? (brut as { genre?: unknown }).genre : undefined;
  if (genre !== 'produit' && genre !== 'prix' && genre !== 'action_produit' && genre !== 'taille') {
    return { ok: false, raisons: ['genre : « produit », « prix », « action_produit » ou « taille ».'] };
  }
  if (!cles(l, 'proposition', brut, CLES_PAR_GENRE[genre])) return { ok: false, raisons: l.raisons };
  let proposition: PropositionReglage | null = null;

  if (genre === 'produit') proposition = lireProduit(l, brut);
  else if (genre === 'prix') {
    const produitId = texteRequis(l, 'produitId', brut.produitId, LONGUEUR_CLE);
    const prix = entierPositif(l, 'prixDicteCentimes', brut.prixDicteCentimes);
    if (prix === null && brut.prixDicteCentimes === null) l.raisons.push('prixDicteCentimes : obligatoire (centimes entiers, > 0).');
    if (l.raisons.length === 0 && prix !== null) proposition = { genre, produitId, prixDicteCentimes: prix };
  } else if (genre === 'action_produit') {
    const produitId = texteRequis(l, 'produitId', brut.produitId, LONGUEUR_CLE);
    const action = ACTIONS_PRODUIT.find((a) => a === brut.action);
    if (action === undefined) l.raisons.push(`action : une de ${ACTIONS_PRODUIT.join(', ')}.`);
    const nouveauNom = texte(l, 'nouveauNom', brut.nouveauNom, LONGUEUR_MAX_NOM);
    const parts = entierPositif(l, 'parts', brut.parts);
    if (action === 'renommer' && nouveauNom === null) l.raisons.push('nouveauNom : obligatoire pour « renommer ».');
    if (action !== undefined && action !== 'renommer' && nouveauNom !== null) l.raisons.push('nouveauNom : null sauf pour « renommer ».');
    const parTaille = action === 'fermer_taille' || action === 'ouvrir_taille';
    if (parTaille && parts === null) l.raisons.push('parts : obligatoire pour une action sur une taille (nombre de parts).');
    if (action !== undefined && !parTaille && parts !== null) l.raisons.push('parts : null sauf pour fermer_taille ou ouvrir_taille.');
    if (l.raisons.length === 0 && action !== undefined) proposition = { genre, produitId, action, nouveauNom, parts };
  } else {
    const cle = texteRequis(l, 'cle', brut.cle, LONGUEUR_CLE);
    if (typeof brut.fermer !== 'boolean') l.raisons.push('fermer : vrai (fermer la taille) ou faux (l’ouvrir).');
    if (l.raisons.length === 0) proposition = { genre, cle, fermer: brut.fermer === true };
  }
  return proposition === null || l.raisons.length > 0 ? { ok: false, raisons: l.raisons } : { ok: true, proposition };
}

// ---------------------------------------------------------------------------
// Contrôle : la fiche
// ---------------------------------------------------------------------------

/** Prénom de remplissage : le prénom n'existe pas encore au stade de la fiche, son refus n'est jamais montré. */
const PAR_A_REMPLIR = 'fiche';

/**
 * Valeur de remplissage d'un prix pas encore dicté, pour que le validateur aille
 * jusqu'au doublon de nom ; jamais montrée, et son refus éventuel est écarté.
 */
const PRIX_DE_REMPLISSAGE = PRIX_MAX_CENTIMES;

type Ligne = FicheReglage['lignes'][number];
const ligne = (libelle: string, valeur: string, aConfirmer = false): Ligne => ({ libelle, valeur: typographier(valeur), aConfirmer });

function suffixeBase(basePrix: string): string {
  return basePrix === 'kg' ? ' / kg' : basePrix === 'personne' ? ' / personne' : '';
}

function libelleDeLaTaille(gateaux: readonly GateauReglableVue[], cle: string): string | null {
  for (const g of gateaux) {
    const t = g.tailles.find((x) => x.cle === cle);
    if (t) return t.libelle;
  }
  return null;
}

/** Libellé du tarif à la lettre : jamais tiré d'une clé (LOI 5). */
function libelleDe(ctx: ContexteReglage, cle: string): string {
  const taille = libelleDeLaTaille(ctx.gateaux, cle);
  if (taille !== null) return taille;
  const gateau = ctx.gateaux.find((g) => g.surCommande === cle && g.gout === null);
  if (gateau) return gateau.libelle;
  const fiche = ctx.ficheDe(cle);
  return fiche ? libelleProduitFiche(fiche) : 'ce produit';
}

function fichePrix(p: Extract<PropositionReglage, { genre: 'prix' }>, ctx: ContexteReglage): FicheReglage {
  const fiche = ctx.ficheDe(p.produitId);
  const refus: Echec[] = [];
  const prix = validerPrixAjout(p.prixDicteCentimes, 'prixCentimes');
  if (!prix.ok) refus.push(prix);
  if (fiche === null) {
    refus.push(signaler('ERR_PRODUIT_INCONNU', {}, { champ: 'produitId' }));
    return { proposition: p, titre: 'Changer un prix', lignes: [], refus, aCompleter: [] };
  }
  const libelle = libelleProduitFiche(fiche);
  const suffixe = suffixeBase(fiche.prix.basePrix);
  const ancien = formaterEuros(fiche.prix.prixCentimes) + suffixe;
  const lignes = [ligne('Produit', libelle), ligne('Prix actuel', ancien)];
  let titre = `${libelle} : ${ancien} → prix à corriger`;
  if (prix.ok) {
    const nouveau = formaterEuros(prix.donnees) + suffixe;
    titre = `${libelle} : ${ancien} → ${nouveau} dès demain`;
    lignes.push(ligne('Nouveau prix', nouveau, true));
  }
  lignes.push(ligne('Effet', 'Dès demain ; l’ancien prix est gardé pour les commandes passées'));
  return { proposition: p, titre: typographier(titre), lignes, refus, aCompleter: [] };
}

function ficheTaille(p: Extract<PropositionReglage, { genre: 'taille' }>, ctx: ContexteReglage): FicheReglage {
  const r = validerChangementTaille({ cle: p.cle, fermer: p.fermer, par: PAR_A_REMPLIR }, ctx.gateaux, (c) => libelleDe(ctx, c));
  const refus: Echec[] = r.ok || r.champ === 'par' ? [] : [r];
  const libelle = libelleDe(ctx, p.cle);
  const apres = p.fermer ? 'fermée' : 'ouverte';
  const taille = ctx.gateaux.flatMap((g) => g.tailles).find((t) => t.cle === p.cle);
  const titre =
    taille === undefined
      ? `${libelle} : ${p.fermer ? 'fermer' : 'ouvrir'} la taille`
      : taille.fermee === p.fermer
        ? `${libelle} : déjà ${apres}`
        : `${libelle} : ${taille.fermee ? 'fermée' : 'ouverte'} → ${apres}, tout de suite`;
  const lignes = [ligne('Taille', libelle)];
  if (taille !== undefined) lignes.push(ligne('Avant', taille.fermee ? 'Fermée' : 'Ouverte'));
  lignes.push(ligne('Après', p.fermer ? 'Fermée' : 'Ouverte', true), ligne('Effet', 'Tout de suite, sur toutes les tablettes à la prochaine ouverture du formulaire'));
  return { proposition: p, titre: typographier(titre), lignes, refus, aCompleter: [] };
}

function ficheAction(p: Extract<PropositionReglage, { genre: 'action_produit' }>, ctx: ContexteReglage): FicheReglage {
  const refus: Echec[] = [];
  const aCompleter: string[] = [];
  const fiche = ctx.ficheDe(p.produitId);
  if (!ctx.ajoutes.has(p.produitId) || fiche === null) refus.push(signaler('ERR_PRODUIT_INCONNU', {}, { champ: 'produitId' }));
  const libelle = fiche ? libelleProduitFiche(fiche) : 'Produit';
  const lignes = [ligne('Produit', libelle)];
  let titre = libelle;
  if (p.action === 'renommer') {
    const nom = validerNomAjout(p.nouveauNom, ctx.nomUtilisable);
    if (!nom.ok) refus.push(nom);
    const nouveau = nom.ok ? nom.donnees : (p.nouveauNom ?? '').trim();
    titre = `${libelle} : renommer en « ${nouveau} »`;
    lignes.push(ligne('Nouveau nom', `« ${nouveau} »`, true));
  } else if (p.action === 'retirer' || p.action === 'remettre') {
    titre = `${libelle} : ${p.action === 'retirer' ? 'retirer de la vente' : 'remettre en vente'}`;
    lignes.push(ligne('Action', p.action === 'retirer' ? 'Retirer de la vente (les commandes prises restent lisibles)' : 'Remettre en vente', true));
  } else {
    const verbe = p.action === 'fermer_taille' ? 'fermer' : 'ouvrir';
    if (p.parts === null) aCompleter.push('taille');
    else {
      titre = `${libelle} : ${verbe} la taille ${p.parts}P`;
      lignes.push(ligne('Taille', `${p.parts}P`, true));
    }
    if (p.parts === null) titre = `${libelle} : ${verbe} une taille`;
  }
  return { proposition: p, titre: typographier(titre), lignes, refus, aCompleter };
}

function ficheProduit(p: Extract<PropositionReglage, { genre: 'produit' }>, ctx: ContexteReglage): FicheReglage {
  const refus: Echec[] = [];
  const aCompleter: string[] = [];
  const type = p.type?.valeur ?? null;
  // Un rayon hors de ceux du comptoir n'est jamais montré (texte de l'IA) : « à compléter ».
  const rayonDit = p.rayon?.valeur ?? null;
  const rayon = rayonDit !== null && ctx.rayons.includes(rayonDit) ? rayonDit : null;
  const remplis = new Set<string>(['nom']);
  const manque = (quoi: string) => aCompleter.push(quoi);

  if (type === null) manque('type');
  let resultat: { ok: true } | Echec = { ok: true };

  if (type === 'simple' || type === null) {
    if (rayon === null) manque('rayon');
    else remplis.add('rayon');
    if (p.prixDicteCentimes === null) manque('prix');
    else remplis.add('prixCentimes');
    if (type === 'simple') {
      resultat = validerProduitSimple(
        { nom: p.nom, rayon: rayon ?? '', prixCentimes: p.prixDicteCentimes ?? PRIX_DE_REMPLISSAGE, enGrille: false },
        ctx,
      );
    } else {
      resultat = validerNomAjout(p.nom, ctx.nomUtilisable);
    }
  } else {
    if (rayon !== null) remplis.add('rayon');
    const avecTailles = type !== 'par_personne';
    const avecPar = type !== 'tailles_fixes';
    if (avecTailles) {
      if (p.tailles.length === 0) manque('tailles');
      else remplis.add('tailles');
    }
    if (avecPar) {
      if (p.prixParPersonneDicteCentimes === null) manque('prix par personne');
      else remplis.add('parPersonne');
      if (p.minimum !== null) remplis.add('minimum');
    }
    resultat = validerGateauAjoute(
      {
        nom: p.nom,
        tailles: p.tailles.map((t) => ({ parts: t.parts, prixCentimes: t.prixDicteCentimes ?? PRIX_DE_REMPLISSAGE })),
        parPersonne: avecPar
          ? { prixCentimes: p.prixParPersonneDicteCentimes ?? PRIX_DE_REMPLISSAGE, minimum: p.minimum }
          : null,
      },
      ctx,
    );
    // Un prix de taille pas encore dicté : « prix » à compléter, jamais un refus.
    if (p.tailles.some((t) => t.prixDicteCentimes === null) && !aCompleter.includes('prix des tailles')) manque('prix des tailles');
  }
  if (!resultat.ok && resultat.champ !== undefined && remplis.has(resultat.champ)) refus.push(resultat);

  const lignes = [ligne('Nom', p.nom)];
  if (p.type !== null) lignes.push(ligne('Type', LIBELLE_TYPE[p.type.valeur], p.type.origine === 'propose'));
  if (p.rayon !== null && rayon !== null) lignes.push(ligne('Rayon', rayon, p.rayon.origine === 'propose'));
  if (p.prixDicteCentimes !== null) lignes.push(ligne('Prix', formaterEuros(p.prixDicteCentimes), true));
  for (const t of p.tailles) {
    lignes.push(ligne(`Taille ${t.parts}P`, t.prixDicteCentimes === null ? 'prix à compléter' : formaterEuros(t.prixDicteCentimes), t.prixDicteCentimes !== null));
  }
  if (p.prixParPersonneDicteCentimes !== null) lignes.push(ligne('Prix par personne', formaterEuros(p.prixParPersonneDicteCentimes), true));
  if (p.minimum !== null) lignes.push(ligne('Minimum', `${p.minimum} parts`, true));
  return { proposition: p, titre: typographier(`Ajouter « ${p.nom.trim()} » au tarif`), lignes, refus, aCompleter };
}

const LIBELLE_TYPE: Record<TypeProduitPropose, string> = {
  simple: 'Produit à la pièce',
  tailles_fixes: 'Gâteau, tailles fixes',
  tailles_puis_par_personne: 'Gâteau, tailles fixes puis prix par personne',
  par_personne: 'Gâteau, prix par personne',
};

/**
 * Fiche d'une proposition de réglage : refus du domaine sur ce qui est rempli,
 * « à compléter » pour le reste, titre et lignes écrits par nous. Rien n'est écrit en base.
 */
export function controlerPropositionReglage(p: PropositionReglage, ctx: ContexteReglage): FicheReglage {
  switch (p.genre) {
    case 'prix':
      return fichePrix(p, ctx);
    case 'taille':
      return ficheTaille(p, ctx);
    case 'action_produit':
      return ficheAction(p, ctx);
    case 'produit':
      return ficheProduit(p, ctx);
  }
}

// ---------------------------------------------------------------------------
// Résumé enregistré (table DemandeAssistant) — jamais de donnée client
// ---------------------------------------------------------------------------

/** Longueur maximale du nom dicté d'un nouveau produit gardé au résumé. */
const NOM_RESUME_MAX = 60;

/**
 * Résumé SANS donnée client d'une fiche de réglage : le libellé du produit (celui du
 * tarif, à la lettre ; le nom dicté, borné à 60 caractères, pour un nouveau produit),
 * l'action, les parts, les NOMS des champs remplis et les codes des refus. Jamais le
 * nouveau nom d'un renommage, ni un prix, ni un texte de l'IA. `ligne.libre` reste faux :
 * le nom dicté d'un nouveau produit n'est pas une « ligne libre » de commande.
 */
export function resumerReglage(f: FicheReglage): ResumeDemande {
  const p = f.proposition;
  const valeurDe = (libelle: string): string | null => f.lignes.find((l) => l.libelle === libelle)?.valeur ?? null;
  const champs: string[] = [];
  let produit: string | null = null;
  let quantite: number | null = null;
  let unite: string | null = null;
  switch (p.genre) {
    case 'produit':
      produit = p.nom.trim().slice(0, NOM_RESUME_MAX).trim() || null;
      unite = p.type?.valeur ?? null;
      if (p.type !== null) champs.push('type');
      if (p.rayon !== null) champs.push('rayon');
      if (p.prixDicteCentimes !== null) champs.push('prix');
      if (p.tailles.length > 0) champs.push('tailles');
      if (p.prixParPersonneDicteCentimes !== null) champs.push('prix par personne');
      if (p.minimum !== null) champs.push('minimum');
      break;
    case 'prix':
      produit = valeurDe('Produit');
      unite = 'prix';
      champs.push('prix');
      break;
    case 'action_produit':
      produit = valeurDe('Produit');
      unite = p.action;
      quantite = p.parts;
      if (p.action === 'renommer') champs.push('nom');
      break;
    case 'taille':
      produit = valeurDe('Taille');
      unite = p.fermer ? 'fermer_taille' : 'ouvrir_taille';
      break;
  }
  return {
    lignes: [{ produit, libre: false, quantite, unite }],
    champs,
    blocages: [...new Set(f.refus.map((e) => e.code))],
  };
}

// ---------------------------------------------------------------------------
// Suggestion « L'ajouter aux produits » (§5.3) — calculée par l'application, jamais par l'IA
// ---------------------------------------------------------------------------

/** Au plus ce nombre de cartes sous un brouillon : une suggestion est un coup de pouce, pas une liste. */
export const SUGGESTIONS_MAX = 3;

export type SuggestionAjout = {
  /** Titre dicté de la ligne libre, tel quel (borné à `LONGUEUR_MAX_NOM`) : montré comme une donnée. */
  libelle: string;
  /**
   * Prix dicté sur la ligne, centimes, SEULEMENT si l'unité de la ligne est la pièce (un prix « par personne » ou « par
   * part » n'est pas un prix à la pièce) ; null sinon, ou s'il n'a pas été dit. Jamais confirmé ici.
   */
  prixDicteCentimes: number | null;
  /** Gâteau ou non, tel que la ligne le porte (dit ou proposé) ; null si inconnu. À confirmer dans la fenêtre. */
  gateau: boolean | null;
  /** Nom existant qui ressemble (« Il existe déjà : … ») ; null s'il n'y en a pas. */
  nomProche: string | null;
};

const sansEspacesEnTrop = (t: string): string => t.trim().replace(/\s+/g, ' ');

/**
 * Une suggestion par ligne LIBRE dont le nom est utilisable (`nomUtilisable` : le nom n'est ni au tarif ni
 * pris, retirés compris, comparaison casse et accents ignorés = celle de `ERR_PRODUIT_DEJA_AU_TARIF`),
 * au plus `SUGGESTIONS_MAX`. Un libellé vide ou de plus de `LONGUEUR_MAX_NOM` caractères ne devient jamais
 * un nom de produit : aucune carte. Le brouillon n'est pas touché ; rien n'est écrit.
 */
export function suggestionsAjout(
  f: FicheBrouillon,
  nomUtilisable: (nom: string) => boolean,
  nomProche: (nom: string) => string | null,
): SuggestionAjout[] {
  const vus = new Set<string>();
  const sortie: SuggestionAjout[] = [];
  for (const l of f.lignes) {
    if (sortie.length >= SUGGESTIONS_MAX) break;
    if (l.type !== 'libre') continue;
    const libelle = sansEspacesEnTrop(l.libelle);
    if (libelle === '' || libelle.length > LONGUEUR_MAX_NOM) continue;
    const cle = libelle.toLocaleLowerCase('fr');
    if (vus.has(cle) || !nomUtilisable(libelle)) continue;
    vus.add(cle);
    const enPieces = l.unite?.valeur.trim().toLocaleLowerCase('fr') === UNITES_LIBRES_PROPOSEES[0];
    sortie.push({ libelle, prixDicteCentimes: enPieces ? l.prixDicteCentimes : null, gateau: l.gateau?.valeur ?? null, nomProche: nomProche(libelle) });
  }
  return sortie;
}
