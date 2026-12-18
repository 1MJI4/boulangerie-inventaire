// src/domaine/assistant.ts
//
// Assistant du manager — règles des PROPOSITIONS (décision du propriétaire du
// 11/12/2026, construit le 12/12/2026 ; conception docs/superpowers/specs/
// 2026-12-11-assistant-manager-design.md §7 et §8.1).
// Propriétaire : agent `regles-metier`. Fonctions pures : le catalogue, les
// jours fermés et les réglages arrivent par `ContexteProposition`.
//
// L'IA n'a aucun droit d'écriture : elle PROPOSE un brouillon, que ce module
//  1. relit (`lireProposition`) — une valeur fausse est une RAISON rendue à
//     l'IA, jamais corrigée en silence ;
//  2. contrôle (`controlerProposition`) en rejouant `blocagesCommande` tel quel
//     (aucune règle dupliquée ici). Au stade de la fiche, seuls les refus qui
//     portent sur ce qui est REMPLI sont montrés (`CODES_STADE_FICHE`) ; le reste
//     va dans « À compléter » et sera exigé par le formulaire, comme aujourd'hui ;
//  3. résume sans aucune donnée client (`resumerBrouillon`) pour la table
//     `DemandeAssistant`.
//
// Niveaux : les refus montrés sont ceux du domaine (BLOQUANTS au formulaire,
// avec leur sortie en un geste) ; sur la fiche ils n'empêchent pas « Ouvrir le
// brouillon » — la correction se fait dans le formulaire. « Je ne sais pas
// faire » est une INFORMATION (`INFO_ASSISTANT_HORS_PORTEE`).
//
// N'interdit pas : une fiche sans nom, sans date, sans heure ou sans quantité
// (elle sort quand même, les champs vides sont « à compléter ») ; une ligne libre
// sans prix (le manager le fixe dans le formulaire, avec son accord).

import type { Echec, Information } from './resultat.ts';
import { signaler, typographier } from './messages.ts';
import { estDateISO, formaterDate } from './calendrier.ts';
import { heureChamp, lireHeure } from './reglement.ts';
import { libelleSelonGout, type LibelleSelonGout } from './libelles.ts';
import { estPosteLibre, type PosteLibre } from './postes.ts';
import { goutDeLaLigne, produitComptoirPourTaille } from './prixComptoir.ts';
import { formaterQuantite } from './unites.ts';
import {
  blocagesCommande,
  libelleProduit,
  quantiteAvecUnite,
  validerPostesLibres,
  type CommandeSaisie,
  type ContexteCommande,
  type LigneSaisie,
} from './commande.ts';

// ---------------------------------------------------------------------------
// Limites (réglages nommés : jamais de nombre nu dans un composant)
// ---------------------------------------------------------------------------

/** Caractères du texte collé (discussion + consigne). */
export const LIMITE_TEXTE_ASSISTANT = 20_000;
/** Captures d'écran par demande. */
export const LIMITE_IMAGES_ASSISTANT = 4;
/** Appels à l'IA par demande (boucle d'outils bornée). */
export const TOURS_MAX_ASSISTANT = 6;
/** Durée totale d'une demande, en millisecondes (vérifiée entre deux appels à l'IA ; l'écran abandonne un peu après). */
export const DELAI_TOTAL_ASSISTANT_MS = 90_000;
/** Marge laissée à l'écran du manager avant d'abandonner, en millisecondes (réponse du serveur en route). */
export const MARGE_ECRAN_ASSISTANT_MS = 10_000;
/** Délai accordé à une revérification de la fiche (sans IA) avant que l'écran rende la main, en ms. */
export const DELAI_CONTROLE_ASSISTANT_MS = 20_000;
/** Demandes par appareil et par jour de Bruxelles. */
export const PLAFOND_DEMANDES_PAR_JOUR = 60;
/** Conservation des lignes `DemandeAssistant`, en mois. */
export const CONSERVATION_DEMANDES_MOIS = 6;
/** Lignes d'une proposition (au-delà : une raison, l'IA doit se reprendre). */
export const LIGNES_MAX_PROPOSITION = 40;

/** Longueurs maximales des textes d'une proposition (espaces de bord retirés). */
const LONGUEURS = {
  client: 60,
  telephone: 30,
  remarques: 500,
  dateDite: 60,
  libelle: 120,
  demande: 120,
  note: 200,
  ecriture: 200,
  formes: 60,
  unite: 30,
  gout: 60,
  produitId: 200,
} as const;
/** Goûts (un par étage) et décorations d'une ligne : au plus 6, de 60 caractères. */
const VALEURS_MAX_LISTE = 6;
/** Longueur de l'objet d'une question (le produit ou la ligne visée). */
const LONGUEUR_OBJET_QUESTION = 80;

// ---------------------------------------------------------------------------
// Types de la proposition
// ---------------------------------------------------------------------------

/** 'dit' : écrit par le manager ou le client. 'propose' : déduit par l'IA → « proposé — à confirmer ». */
export type OrigineChamp = 'dit' | 'propose';
export type ChampPropose<T> = { valeur: T; origine: OrigineChamp } | null;

export type LigneCatalogueProposee = {
  type: 'catalogue';
  produitId: string;
  /** Les mots de la demande (« croissants beurre »), pour montrer la correspondance. */
  demande: string;
  quantite: number | null; // pièces, parts, ou grammes pour un produit au kilo
  gouts: string[]; // goût(s), viande ou sorte (une valeur par étage)
  formes: string | null; // Number Cake : « 25 »
  ecriture: string | null;
  note: string | null;
  decorations: string[];
};
export type LigneLibreProposee = {
  type: 'libre';
  libelle: string; // titre dicté, tel quel
  quantite: number | null;
  gateau: ChampPropose<boolean>;
  unite: ChampPropose<string>;
  postes: ChampPropose<PosteLibre[]>;
  /** Seulement si le manager l'a dicté ; toujours montré « à confirmer ». Entier > 0. */
  prixDicteCentimes: number | null;
  gout: string | null;
  ecriture: string | null;
  note: string | null;
};
export type LigneProposee = LigneCatalogueProposee | LigneLibreProposee;

export type PropositionBrouillon = {
  client: string | null;
  telephone: string | null;
  dateRetrait: string | null; // AAAA-MM-JJ
  /** Les mots de la date (« samedi ») quand elle a été calculée. */
  dateDite: string | null;
  heureRetrait: string | null; // HH:MM
  remarques: string | null;
  lignes: LigneProposee[];
};

// ---------------------------------------------------------------------------
// Relecture de la sortie de l'IA
// ---------------------------------------------------------------------------

type Lecteur = { raisons: string[] };

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Objet STRICT : toutes les clés attendues présentes, aucune autre. */
function cles(l: Lecteur, chemin: string, v: unknown, attendues: readonly string[]): v is Record<string, unknown> {
  if (!estObjet(v)) {
    l.raisons.push(`${chemin} : un objet est attendu.`);
    return false;
  }
  let ok = true;
  for (const k of Object.keys(v)) {
    if (!attendues.includes(k)) {
      l.raisons.push(`${chemin}.${k} : champ inconnu, à retirer.`);
      ok = false;
    }
  }
  for (const k of attendues) {
    if (!(k in v)) {
      l.raisons.push(`${chemin}.${k} : champ manquant (null s'il est vide).`);
      ok = false;
    }
  }
  return ok;
}

/** Chaîne nettoyée ; chaîne vide → null ; trop longue ou pas une chaîne → raison. */
function texte(l: Lecteur, chemin: string, v: unknown, max: number): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') {
    l.raisons.push(`${chemin} : une chaîne ou null est attendue.`);
    return null;
  }
  const t = v.trim();
  if (t === '') return null;
  if (t.length > max) {
    l.raisons.push(`${chemin} : ${max} caractères au plus.`);
    return null;
  }
  return t;
}

/** Chaîne obligatoire, non vide. */
function texteRequis(l: Lecteur, chemin: string, v: unknown, max: number): string {
  const t = texte(l, chemin, v, max);
  if (t === null && (v === null || (typeof v === 'string' && v.trim() === ''))) {
    l.raisons.push(`${chemin} : obligatoire, ne peut pas être vide.`);
  }
  return t ?? '';
}

/** Entier > 0 ou null. */
function entierPositif(l: Lecteur, chemin: string, v: unknown): number | null {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v <= 0) {
    l.raisons.push(`${chemin} : un nombre entier supérieur à 0, ou null.`);
    return null;
  }
  return v;
}

/**
 * Liste de textes courts (goûts, décorations). Une entrée vide est une RAISON,
 * jamais retirée : retirer « » de ['Vanille', '', 'Chocolat'] décalerait les étages.
 */
function listeTextes(l: Lecteur, chemin: string, v: unknown): string[] {
  if (!Array.isArray(v)) {
    l.raisons.push(`${chemin} : une liste est attendue ([] si vide).`);
    return [];
  }
  if (v.length > VALEURS_MAX_LISTE) {
    l.raisons.push(`${chemin} : ${VALEURS_MAX_LISTE} valeurs au plus.`);
    return [];
  }
  const sortie: string[] = [];
  v.forEach((x, i) => {
    const t = texte(l, `${chemin}[${i}]`, x, LONGUEURS.gout);
    if (t !== null) sortie.push(t);
    else if (x === null || (typeof x === 'string' && x.trim() === '')) {
      l.raisons.push(`${chemin}[${i}] : valeur vide, à retirer de la liste ou à remplir.`);
    }
  });
  return sortie;
}

/** Champ « proposé » : null, ou { valeur, origine } dont la valeur est lue par `lire`. */
function champPropose<T>(
  l: Lecteur,
  chemin: string,
  v: unknown,
  lire: (valeur: unknown) => T | null,
): ChampPropose<T> {
  if (v === null) return null;
  if (!cles(l, chemin, v, ['valeur', 'origine'])) return null;
  if (v.origine !== 'dit' && v.origine !== 'propose') {
    l.raisons.push(`${chemin}.origine : « dit » ou « propose ».`);
    return null;
  }
  const valeur = lire(v.valeur);
  return valeur === null ? null : { valeur, origine: v.origine };
}

const CLES_PROPOSITION = ['client', 'telephone', 'dateRetrait', 'dateDite', 'heureRetrait', 'remarques', 'lignes'] as const;
const CLES_CATALOGUE = ['type', 'produitId', 'demande', 'quantite', 'gouts', 'formes', 'ecriture', 'note', 'decorations'] as const;
const CLES_LIBRE = [
  'type', 'libelle', 'quantite', 'gateau', 'unite', 'postes', 'prixDicteCentimes', 'gout', 'ecriture', 'note',
] as const;

function lireLigne(l: Lecteur, chemin: string, v: unknown): LigneProposee | null {
  if (!estObjet(v) || (v.type !== 'catalogue' && v.type !== 'libre')) {
    l.raisons.push(`${chemin}.type : « catalogue » ou « libre ».`);
    return null;
  }
  if (v.type === 'catalogue') {
    if (!cles(l, chemin, v, CLES_CATALOGUE)) return null;
    return {
      type: 'catalogue',
      produitId: texteRequis(l, `${chemin}.produitId`, v.produitId, LONGUEURS.produitId),
      demande: texteRequis(l, `${chemin}.demande`, v.demande, LONGUEURS.demande),
      quantite: entierPositif(l, `${chemin}.quantite`, v.quantite),
      gouts: listeTextes(l, `${chemin}.gouts`, v.gouts),
      formes: texte(l, `${chemin}.formes`, v.formes, LONGUEURS.formes),
      ecriture: texte(l, `${chemin}.ecriture`, v.ecriture, LONGUEURS.ecriture),
      note: texte(l, `${chemin}.note`, v.note, LONGUEURS.note),
      decorations: listeTextes(l, `${chemin}.decorations`, v.decorations),
    };
  }
  if (!cles(l, chemin, v, CLES_LIBRE)) return null;
  return {
    type: 'libre',
    libelle: texteRequis(l, `${chemin}.libelle`, v.libelle, LONGUEURS.libelle),
    quantite: entierPositif(l, `${chemin}.quantite`, v.quantite),
    gateau: champPropose(l, `${chemin}.gateau`, v.gateau, (x) => {
      if (typeof x === 'boolean') return x;
      l.raisons.push(`${chemin}.gateau.valeur : vrai ou faux.`);
      return null;
    }),
    unite: champPropose(l, `${chemin}.unite`, v.unite, (x) => texte(l, `${chemin}.unite.valeur`, x, LONGUEURS.unite)),
    postes: champPropose(l, `${chemin}.postes`, v.postes, (x) => {
      const r = Array.isArray(x) && x.length > 0 && x.every(estPosteLibre) ? validerPostesLibres(x) : null;
      if (r?.ok) return r.donnees;
      l.raisons.push(`${chemin}.postes.valeur : des postes parmi patissier, atelier, boulanger, ou « tous » seul.`);
      return null;
    }),
    prixDicteCentimes: entierPositif(l, `${chemin}.prixDicteCentimes`, v.prixDicteCentimes),
    gout: texte(l, `${chemin}.gout`, v.gout, LONGUEURS.gout),
    ecriture: texte(l, `${chemin}.ecriture`, v.ecriture, LONGUEURS.ecriture),
    note: texte(l, `${chemin}.note`, v.note, LONGUEURS.note),
  };
}

/**
 * Revalidation de la sortie de l'IA. `raisons` : phrases courtes rendues à
 * l'IA, jamais montrées au manager. Une valeur fausse donne une raison, jamais
 * une correction silencieuse (seuls les espaces de bord sont retirés ; une
 * chaîne vide vaut null).
 */
export function lireProposition(
  brut: unknown,
): { ok: true; proposition: PropositionBrouillon } | { ok: false; raisons: string[] } {
  const l: Lecteur = { raisons: [] };
  if (!cles(l, 'proposition', brut, CLES_PROPOSITION)) return { ok: false, raisons: l.raisons };

  const dateBrute = texte(l, 'dateRetrait', brut.dateRetrait, 10);
  let dateRetrait: string | null = null;
  if (dateBrute !== null) {
    if (estDateISO(dateBrute)) dateRetrait = dateBrute;
    else l.raisons.push('dateRetrait : une date réelle AAAA-MM-JJ, ou null.');
  }
  const heureBrute = texte(l, 'heureRetrait', brut.heureRetrait, 10);
  let heureRetrait: string | null = null;
  if (heureBrute !== null) {
    const minutes = lireHeure(heureBrute);
    if (minutes === null) l.raisons.push('heureRetrait : une heure HH:MM entre 00:00 et 23:59, ou null.');
    else heureRetrait = heureChamp(minutes);
  }

  const lignes: LigneProposee[] = [];
  if (!Array.isArray(brut.lignes)) {
    l.raisons.push('lignes : une liste est attendue ([] si aucune).');
  } else if (brut.lignes.length > LIGNES_MAX_PROPOSITION) {
    l.raisons.push(`lignes : ${LIGNES_MAX_PROPOSITION} lignes au plus.`);
  } else {
    brut.lignes.forEach((x, i) => {
      const lu = lireLigne(l, `lignes[${i}]`, x);
      if (lu) lignes.push(lu);
    });
  }

  const proposition: PropositionBrouillon = {
    client: texte(l, 'client', brut.client, LONGUEURS.client),
    telephone: texte(l, 'telephone', brut.telephone, LONGUEURS.telephone),
    dateRetrait,
    dateDite: texte(l, 'dateDite', brut.dateDite, LONGUEURS.dateDite),
    heureRetrait,
    remarques: texte(l, 'remarques', brut.remarques, LONGUEURS.remarques),
    lignes,
  };
  return l.raisons.length > 0 ? { ok: false, raisons: l.raisons } : { ok: true, proposition };
}

// ---------------------------------------------------------------------------
// La fiche : contrôle au stade de la proposition
// ---------------------------------------------------------------------------

export type ContexteProposition = Pick<
  ContexteCommande,
  'resoudre' | 'joursFermes' | 'delais' | 'reglement' | 'correspondancesComptoir' | 'goutsSurCommande' | 'formes' | 'taillesInterdites'
> & { aujourdhui: string; heure: string; libellesSelonGout?: readonly LibelleSelonGout[] };

export type LigneFiche = {
  type: 'catalogue' | 'libre';
  produitId: string | null;
  /** R60 : gâteau sur commande d'origine quand la ligne est devenue un gâteau du comptoir. */
  origineSurCommande: string | null;
  /** Libellé du catalogue à la lettre (LOI 5), ou titre dicté d'une ligne libre. */
  libelle: string;
  /** Mots de la demande, seulement s'ils diffèrent du libellé (casse, accents et espaces ignorés) ; sinon null. */
  demande: string | null;
  /** Quantité de la saisie (1 pour un gâteau du comptoir) ; null = à compléter. */
  quantite: number | null;
  /** « 12 parts », « 30 pièces », « 1,500 kg », « 8 personnes »… ; null si la quantité manque. */
  quantiteAffichee: string | null;
  /**
   * Mot de la quantité pour la corriger sur la fiche : « kg » (grammes), « personnes », « pièces »,
   * ou l'unité choisie d'une ligne libre ('' sans unité).
   */
  uniteQuantite: string;
  /** Prix lu au catalogue pour une ligne catalogue ; null pour une ligne libre. */
  prixUnitaireCentimes: number | null;
  prixDicteCentimes: number | null;
  gouts: string[];
  formes: string | null;
  ecriture: string | null;
  note: string | null;
  decorations: string[];
  gateau: ChampPropose<boolean>;
  unite: ChampPropose<string>;
  postes: ChampPropose<PosteLibre[]>;
  /** Refus du domaine sur cette ligne (messages et sorties habituels). */
  blocages: Echec[];
};
export type FicheBrouillon = {
  client: string | null;
  telephone: string | null;
  dateRetrait: string | null;
  /** « samedi 19 décembre » (formaterDate) ; null sans date. */
  dateEnToutesLettres: string | null;
  dateDite: string | null;
  heureRetrait: string | null;
  remarques: string | null;
  lignes: LigneFiche[];
  /** Refus sur la date ou l'heure. */
  blocages: Echec[];
  /** Libellés humains de ce qui manque : « nom du client », « quantité (Croissant) », « prix (…) »… */
  aCompleter: string[];
};

/**
 * Codes rejoués au stade de la fiche : ceux qui ne dépendent que de ce qui est
 * rempli (produit, date, heure, quantité, goût). Les autres (nom, acompte, prix
 * libre, postes, forme, accords…) attendent la validation du formulaire.
 * Revue du 12/12/2026 : ajout d'une ligne par gâteau du comptoir
 * (ERR_QUANTITE_INVALIDE), du délai d'un gâteau à étages (ERR_DELAI_TROP_COURT),
 * du prix du comptoir R60 (ERR_PRIX_COMPTOIR) et des produits invendables tels
 * quels au tarif (ERR_PRODUIT_SANS_REGIME, ERR_UNITE_INCOHERENTE).
 */
export const CODES_STADE_FICHE: readonly string[] = [
  'ERR_JOUR_FERME',
  'ERR_DATE_PASSEE',
  'ERR_PERIODE_CONGES',
  'ERR_DELAI_TROP_COURT',
  'ERR_HEURE_HORS_OUVERTURE',
  'ERR_PRODUIT_INCONNU',
  'ERR_TARIF_ABSENT',
  'ERR_PRODUIT_SANS_REGIME',
  'ERR_UNITE_INCOHERENTE',
  'ERR_QUANTITE_INVALIDE',
  'ERR_PRIX_COMPTOIR',
  'ERR_QUANTITE_MIN',
  'ERR_NB_SYMBOLES_MANQUANT',
  'ERR_TAILLE_NON_STANDARD',
  'ERR_TAILLE_INTERDITE',
  'ERR_GOUT_MANQUANT',
  'ERR_GOUT_RESERVE',
  'ERR_VIANDE_MANQUANTE',
];

/** Refus qui visent la QUANTITÉ d'une ligne : jamais montrés quand elle est vide. */
const CODES_DE_QUANTITE: readonly string[] = [
  // Quantité vide → 0 pour le domaine → ERR_QUANTITE_INVALIDE : c'est « à compléter », pas un refus.
  'ERR_QUANTITE_INVALIDE',
  'ERR_PRIX_COMPTOIR',
  'ERR_QUANTITE_MIN',
  'ERR_NB_SYMBOLES_MANQUANT',
  'ERR_TAILLE_NON_STANDARD',
  'ERR_TAILLE_INTERDITE',
];

/** Comparaison des mots de la demande au libellé : casse, accents et espaces ignorés. */
function comparable(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr').replace(/\s+/g, '');
}

/** Ligne de la proposition, telle que l'écran la saisirait (R60 compris), plus ce qu'il faut pour l'afficher. */
type Preparee = {
  saisie: LigneSaisie;
  produitId: string | null;
  origineSurCommande: string | null;
  quantite: number | null;
  /** Parts demandées d'un gâteau devenu gâteau du comptoir (R60). */
  partsOrigine: number | null;
};

function preparer(l: LigneProposee, ctx: ContexteProposition): Preparee {
  // Quantité absente : 0, refusé par le domaine puis écarté (« à compléter »).
  const quantite = l.quantite ?? 0;
  if (l.type === 'libre') {
    return {
      saisie: {
        libelle: l.libelle,
        ligneLibre: true,
        quantite,
        gateauLibre: l.gateau?.valeur ?? null,
        uniteLibre: l.unite?.valeur ?? null,
        postesLibres: l.postes?.valeur ?? null,
        prixUnitaireCentimes: l.prixDicteCentimes,
        gouts: l.gout ? [l.gout] : [],
        texteGateau: l.ecriture,
      },
      produitId: null,
      origineSurCommande: null,
      quantite: l.quantite,
      partsOrigine: null,
    };
  }
  const saisie: LigneSaisie = {
    produitId: l.produitId,
    quantite,
    gouts: l.gouts,
    formes: l.formes,
    texteGateau: l.ecriture,
  };
  // R60, exactement comme `choisirTaille` de l'écran : une taille qui existe au
  // comptoir fait de la ligne le gâteau du comptoir (quantité 1), s'il est au tarif.
  const comptoir = produitComptoirPourTaille(l.produitId, l.quantite, ctx.correspondancesComptoir, goutDeLaLigne(l.gouts));
  if (comptoir && ctx.resoudre(comptoir, ctx.aujourdhui).ok) {
    return {
      saisie: { ...saisie, produitId: comptoir, origineSurCommande: l.produitId, quantite: 1 },
      produitId: comptoir,
      origineSurCommande: l.produitId,
      quantite: 1,
      partsOrigine: l.quantite,
    };
  }
  return { saisie, produitId: l.produitId, origineSurCommande: null, quantite: l.quantite, partsOrigine: null };
}

/** « 12 personnes », « 6 pièces », « 1,500 kg » ; null sans quantité. */
function quantiteAffichee(l: LigneProposee, p: Preparee, ctx: ContexteProposition): string | null {
  if (l.quantite === null) return null;
  if (l.type === 'libre') {
    // HYPOTHÈSE À VALIDER : sans unité choisie, le nombre seul — jamais « pièces »
    // par défaut (« 8 quoi ? », propriétaire 26/11/2026 : l'unité n'est jamais déduite).
    return l.unite ? quantiteAvecUnite(l.quantite, l.unite.valeur) : String(l.quantite);
  }
  // Comme le bon (propriétaire, 19/11/2026 et 12/12/2026) : « 10 personnes », jamais « 10 parts ».
  if (p.partsOrigine !== null) return quantiteAvecUnite(p.partsOrigine, 'personnes');
  const r = p.produitId ? ctx.resoudre(p.produitId, ctx.aujourdhui) : null;
  if (r?.ok) {
    if (r.donnees.produit.unite === 'kg') return formaterQuantite('kg', l.quantite);
    if (r.donnees.prix.basePrix === 'personne') return quantiteAvecUnite(l.quantite, 'personnes');
  }
  return quantiteAvecUnite(l.quantite, 'pièces');
}

/** Mot de la quantité à corriger : l'unité du produit (kg, personnes, pièces), ou celle d'une ligne libre. */
function uniteQuantite(l: LigneProposee, p: Preparee, ctx: ContexteProposition): string {
  if (l.type === 'libre') return l.unite?.valeur ?? '';
  if (p.partsOrigine !== null) return 'personnes';
  const r = p.produitId ? ctx.resoudre(p.produitId, ctx.aujourdhui) : null;
  if (r?.ok) {
    if (r.donnees.produit.unite === 'kg') return 'kg';
    if (r.donnees.prix.basePrix === 'personne') return 'personnes';
  }
  return 'pièces';
}

/** Numéro de ligne visé par un refus (« lignes[2].quantite » → 2), null pour la commande. */
function indexDeLigne(champ: string | undefined): number | null {
  const m = /^lignes\[(\d+)\]\./.exec(champ ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * Fiche d'un brouillon proposé. Construit la `CommandeSaisie` que le formulaire
 * enverrait (client vide si absent, WhatsApp, prise = maintenant, acompte
 * symbolique comme la simulation des brouillons) et rejoue `blocagesCommande` :
 * aucune règle n'est dupliquée ici. Ne garde que les refus de
 * `CODES_STADE_FICHE` dont le champ visé est rempli.
 */
export function controlerProposition(p: PropositionBrouillon, ctx: ContexteProposition): FicheBrouillon {
  const preparees = p.lignes.map((l) => preparer(l, ctx));
  const saisie: CommandeSaisie = {
    client: p.client ?? '',
    telephone: p.telephone ?? '',
    parWhatsapp: true,
    datePrise: ctx.aujourdhui,
    heurePrise: ctx.heure,
    dateRetrait: p.dateRetrait ?? '',
    heureRetrait: p.heureRetrait,
    lignes: preparees.map((x) => x.saisie),
    acompteCentimes: 1,
  };
  const contexte: ContexteCommande = {
    resoudre: ctx.resoudre,
    joursFermes: ctx.joursFermes,
    delais: ctx.delais,
    reglement: ctx.reglement,
    correspondancesComptoir: ctx.correspondancesComptoir,
    goutsSurCommande: ctx.goutsSurCommande,
    formes: ctx.formes,
    taillesInterdites: ctx.taillesInterdites,
    aujourdhui: ctx.aujourdhui,
  };

  const blocages: Echec[] = [];
  const parLigne: Echec[][] = p.lignes.map(() => []);
  for (const e of blocagesCommande(saisie, contexte)) {
    if (!CODES_STADE_FICHE.includes(e.code)) continue;
    const i = indexDeLigne(e.champ);
    if (i === null) {
      if (e.champ === 'dateRetrait' && p.dateRetrait === null) continue;
      if (e.champ === 'heureRetrait' && p.heureRetrait === null) continue;
      blocages.push(e);
    } else if (parLigne[i]) {
      if (p.lignes[i].quantite === null && CODES_DE_QUANTITE.includes(e.code)) continue;
      parLigne[i].push(e);
    }
  }

  const aCompleter: string[] = [];
  if (p.client === null) aCompleter.push('nom du client');
  if (p.dateRetrait === null) aCompleter.push('date de retrait');
  if (p.heureRetrait === null) aCompleter.push('heure de retrait');

  const lignes = p.lignes.map((l, i): LigneFiche => {
    const prep = preparees[i];
    const fiche = prep.produitId ? ctx.resoudre(prep.produitId, ctx.aujourdhui) : null;
    let libelle: string;
    if (l.type === 'libre') libelle = l.libelle;
    else if (fiche?.ok) {
      libelle = libelleSelonGout(prep.produitId, l.gouts, ctx.libellesSelonGout ?? []) ?? libelleProduit(fiche.donnees);
    } else libelle = l.demande;
    const demande = l.type === 'catalogue' && comparable(l.demande) !== comparable(libelle) ? l.demande : null;

    if (l.quantite === null) aCompleter.push(`quantité (${libelle})`);
    if (l.type === 'libre') {
      if (l.gateau === null) aCompleter.push(`gâteau ou non (${libelle})`);
      if (l.postes === null) aCompleter.push(`qui le fait (${libelle})`);
      if (l.unite === null) aCompleter.push(`unité (${libelle})`);
      if (l.prixDicteCentimes === null) aCompleter.push(`prix (${libelle})`);
    }

    return {
      type: l.type,
      produitId: prep.produitId,
      origineSurCommande: prep.origineSurCommande,
      libelle,
      demande,
      quantite: prep.quantite,
      quantiteAffichee: quantiteAffichee(l, prep, ctx),
      uniteQuantite: uniteQuantite(l, prep, ctx),
      prixUnitaireCentimes: l.type === 'catalogue' && fiche?.ok ? fiche.donnees.prix.prixCentimes : null,
      prixDicteCentimes: l.type === 'libre' ? l.prixDicteCentimes : null,
      gouts: l.type === 'libre' ? (l.gout ? [l.gout] : []) : [...l.gouts],
      formes: l.type === 'catalogue' ? l.formes : null,
      ecriture: l.ecriture,
      note: l.note,
      decorations: l.type === 'catalogue' ? [...l.decorations] : [],
      gateau: l.type === 'libre' ? l.gateau : null,
      unite: l.type === 'libre' ? l.unite : null,
      postes: l.type === 'libre' ? l.postes : null,
      blocages: parLigne[i],
    };
  });

  return {
    client: p.client,
    telephone: p.telephone,
    dateRetrait: p.dateRetrait,
    dateEnToutesLettres: p.dateRetrait !== null && estDateISO(p.dateRetrait) ? formaterDate(p.dateRetrait) : null,
    dateDite: p.dateDite,
    heureRetrait: p.heureRetrait,
    remarques: p.remarques,
    lignes,
    blocages,
    aCompleter,
  };
}

/**
 * Petits lecteurs stricts réutilisés par les propositions de réglage
 * (`assistantReglages.ts`) : une seule façon de relire une sortie de l'IA.
 */
export type { Lecteur };
export const LECTEURS = { cles, texte, texteRequis, entierPositif, champPropose };

// ---------------------------------------------------------------------------
// Demandes enregistrées : genre, issue, champs corrigés
// ---------------------------------------------------------------------------

export type GenreDemande = 'brouillon' | 'question' | 'hors_portee' | 'echec' | 'produit' | 'prix' | 'taille' | 'autre';
export const ISSUES_DEMANDE = ['confirmee', 'confirmee_corrigee', 'abandonnee', 'remplacee', 'hors_portee'] as const;
export type IssueDemande = (typeof ISSUES_DEMANDE)[number];
export const CHAMPS_CORRIGEABLES = [
  'client', 'telephone', 'date', 'heure', 'remarques', 'ligne_ajoutee', 'ligne_retiree',
  'produit', 'quantite', 'gout', 'ecriture', 'note', 'decorations', 'formes', 'unite', 'gateau', 'postes', 'prix',
] as const;
export type ChampCorrigeable = (typeof CHAMPS_CORRIGEABLES)[number];

function estChampCorrigeable(v: unknown): v is ChampCorrigeable {
  return typeof v === 'string' && (CHAMPS_CORRIGEABLES as readonly string[]).includes(v);
}

/** Ne garde que les valeurs de `CHAMPS_CORRIGEABLES`, sans doublon, dans l'ordre reçu. */
export function lireChampsCorriges(brut: unknown): ChampCorrigeable[] {
  if (!Array.isArray(brut)) return [];
  return [...new Set(brut.filter(estChampCorrigeable))];
}

// ---------------------------------------------------------------------------
// « Je ne sais pas faire »
// ---------------------------------------------------------------------------

export const MOTIFS_HORS_PORTEE = [
  'unite_ligne_catalogue', 'produit_ou_prix', 'reglage', 'annulation',
  'produit_importe', 'taille_non_reglable', 'produit_non_gere', 'autre',
] as const;
export type MotifHorsPortee = (typeof MOTIFS_HORS_PORTEE)[number];

/** Table FERMÉE : ces textes sont à nous, jamais à l'IA. `bouton` : texte du lien vers le chemin manuel. */
const HORS_PORTEE: Record<MotifHorsPortee, { quoi: string; chemin: string; lien: { libelle: string; href: string } | null }> = {
  unite_ligne_catalogue: {
    quoi: 'écrire un autre mot que celui du tarif après la quantité d’un produit du tarif',
    chemin: 'Écrivez-le dans la note de la ligne.',
    lien: { libelle: 'Ouvrir le formulaire', href: '/brouillons/nouveau' },
  },
  produit_ou_prix: {
    quoi: 'créer un produit ou changer un prix',
    chemin: 'Faites-le dans Réglages, Produits.',
    lien: { libelle: 'Ouvrir les réglages', href: '/commandes/reglages' },
  },
  reglage: {
    quoi: 'changer un réglage',
    chemin: 'Faites-le dans Réglages.',
    lien: { libelle: 'Ouvrir les réglages', href: '/commandes/reglages' },
  },
  annulation: {
    quoi: 'annuler une commande',
    chemin: 'Ouvrez la commande, puis Annuler.',
    lien: { libelle: 'Ouvrir les commandes', href: '/commandes' },
  },
  // Étape 4 (18/12/2026) : produits, prix et tailles. Un produit du tarif importé ne se renomme ni ne se retire.
  produit_importe: {
    quoi: 'renommer ou retirer un produit du tarif importé',
    chemin: 'Ces produits ne changent que par un nouveau tarif ; seul leur prix se change, dans Réglages, Produits.',
    lien: { libelle: 'Ouvrir les réglages', href: '/commandes/reglages' },
  },
  taille_non_reglable: {
    quoi: 'ouvrir ou fermer cette taille',
    chemin: 'Seules les tailles des gâteaux du comptoir se règlent, dans Réglages.',
    lien: { libelle: 'Ouvrir les réglages', href: '/commandes/reglages' },
  },
  produit_non_gere: {
    quoi: 'ajouter ce genre de produit',
    chemin: 'Un produit au kilo, de traiteur ou sur commande vient du tarif importé.',
    lien: null,
  },
  autre: {
    quoi: 'faire cette demande',
    chemin: 'Utilisez les écrans habituels.',
    lien: null,
  },
};

/** Textes à nous pour INFO_ASSISTANT_HORS_PORTEE + chemin manuel éventuel. */
export function horsPortee(motif: MotifHorsPortee): {
  information: Information;
  chemin: { libelle: string; href: string } | null;
} {
  const h = HORS_PORTEE[motif];
  return {
    information: signaler('INFO_ASSISTANT_HORS_PORTEE', { quoi: h.quoi, chemin: h.chemin }),
    chemin: h.lien ? { ...h.lien } : null,
  };
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export const SUJETS_QUESTION = ['date_retrait', 'heure_retrait', 'quantite', 'taille', 'gout', 'produit', 'rayon', 'autre'] as const;
export type SujetQuestion = (typeof SUJETS_QUESTION)[number];

const QUESTIONS: Record<SujetQuestion, { seule: string; pour: (objet: string) => string }> = {
  date_retrait: { seule: 'Pour quel jour ?', pour: (o) => `« ${o} » : pour quel jour ?` },
  heure_retrait: { seule: 'À quelle heure ?', pour: (o) => `« ${o} » : à quelle heure ?` },
  quantite: { seule: 'Combien ?', pour: (o) => `Combien pour « ${o} » ?` },
  taille: { seule: 'Combien de parts ?', pour: (o) => `Combien de parts pour « ${o} » ?` },
  gout: { seule: 'Quel goût ?', pour: (o) => `Quel goût pour « ${o} » ?` },
  produit: { seule: 'Quel produit ?', pour: (o) => `Quel produit pour « ${o} » ?` },
  rayon: { seule: 'Dans quel rayon ?', pour: (o) => `Dans quel rayon pour « ${o} » ?` },
  autre: { seule: 'Pouvez-vous préciser ?', pour: (o) => `Pouvez-vous préciser « ${o} » ?` },
};

/**
 * Question en français, écrite par nous : « Pour quel jour ? », « Combien de
 * parts pour « Layer Cake » ? »… `objet` (coupé à 80 caractères) : le produit
 * ou la ligne visée ; vide → la question seule.
 */
export function texteQuestion(sujet: SujetQuestion, objet: string | null): string {
  const o = (objet ?? '').replace(/[«»]/g, '').replace(/\s+/g, ' ').trim().slice(0, LONGUEUR_OBJET_QUESTION).trim();
  const q = QUESTIONS[sujet];
  return typographier(o === '' ? q.seule : q.pour(o));
}

// ---------------------------------------------------------------------------
// Résumé enregistré (table DemandeAssistant) — jamais de donnée client
// ---------------------------------------------------------------------------

/** Ce qu'on garde d'une demande : jamais nom, téléphone, remarques, écriture, note, texte collé. */
export type ResumeDemande = {
  lignes: { produit: string | null; libre: boolean; quantite: number | null; unite: string | null }[];
  champs: string[]; // champs remplis : 'date', 'heure', 'gout', 'ecriture', 'note', 'remarques'…
  blocages: string[]; // codes ERR_ montrés sur la fiche
  motif?: MotifHorsPortee;
  sujet?: SujetQuestion;
};

/** Unité d'une ligne pour le résumé : le mot de `quantiteAffichee` sans le nombre (« parts », « kg »). */
function uniteDuResume(l: LigneFiche): string | null {
  if (l.type === 'libre') return l.unite?.valeur ?? null;
  if (l.quantiteAffichee === null) return null;
  return l.quantiteAffichee.replace(/^-?[\d,]+\s+/, '') || null;
}

/**
 * Résumé SANS donnée client : clés de produit, quantités, unités, NOMS des
 * champs remplis (jamais leur valeur), codes des refus montrés. Les titres des
 * lignes libres sont rendus à part (`libellesLibres`, conception §8.1).
 */
export function resumerBrouillon(f: FicheBrouillon): { resume: ResumeDemande; libellesLibres: string[] } {
  const remplis = new Set<string>();
  if (f.client !== null) remplis.add('client');
  if (f.telephone !== null) remplis.add('telephone');
  if (f.dateRetrait !== null) remplis.add('date');
  if (f.heureRetrait !== null) remplis.add('heure');
  if (f.remarques !== null) remplis.add('remarques');
  for (const l of f.lignes) {
    if (l.quantite !== null) remplis.add('quantite');
    if (l.gouts.length > 0) remplis.add('gout');
    if (l.ecriture !== null) remplis.add('ecriture');
    if (l.note !== null) remplis.add('note');
    if (l.decorations.length > 0) remplis.add('decorations');
    if (l.formes !== null) remplis.add('formes');
    if (l.unite !== null) remplis.add('unite');
    if (l.gateau !== null) remplis.add('gateau');
    if (l.postes !== null) remplis.add('postes');
    if (l.prixDicteCentimes !== null) remplis.add('prix');
  }
  const champs = CHAMPS_CORRIGEABLES.filter((c) => remplis.has(c));
  const blocages = [...new Set([...f.blocages, ...f.lignes.flatMap((l) => l.blocages)].map((e) => e.code))];
  return {
    resume: {
      lignes: f.lignes.map((l) => ({
        // Clé gardée seulement si elle a été LUE au catalogue (prix trouvé) : une
        // clé inconnue est un texte libre de l'IA, qui peut contenir une donnée client.
        produit: l.type === 'catalogue' && l.prixUnitaireCentimes !== null ? l.produitId : null,
        libre: l.type === 'libre',
        quantite: l.quantite,
        unite: uniteDuResume(l),
      })),
      champs,
      blocages,
    },
    libellesLibres: f.lignes.filter((l) => l.type === 'libre').map((l) => l.libelle),
  };
}
