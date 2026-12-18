// src/app/api/assistant/corps.ts
//
// Lecture des corps de POST et PATCH de /api/assistant (assistant du manager,
// 12/12/2026) : fonctions pures, sans base ni réseau, testées seules.
// Propriétaire : agent `securite`.
//
//  - Les limites viennent du domaine (LIMITE_TEXTE_ASSISTANT, LIMITE_IMAGES_ASSISTANT) :
//    aucun nombre nu ici, hors le poids d'une image (TAILLE_MAX_IMAGE_OCTETS).
//  - `precedente` (proposition renvoyée par le NAVIGATEUR pour « corriger par une
//    phrase ») n'est jamais crue : elle est relue par `lireProposition`, et la
//    demande est refusée si elle est invalide (rien ne part à l'IA).
//    Ses clés de produit sont ensuite relues contre le catalogue du jour
//    (`verifierClesPrecedente`), avant toute réservation et tout appel à l'IA.
//  - Aucun refus ne recopie le texte reçu (ni dans le message, ni dans le champ).

import {
  LIMITE_IMAGES_ASSISTANT,
  LIMITE_TEXTE_ASSISTANT,
  lireChampsCorriges,
  lireProposition,
  type ChampCorrigeable,
  type IssueDemande,
  type PropositionBrouillon,
} from '../../../domaine/assistant.ts';
import { lirePropositionReglage, type PropositionReglage } from '../../../domaine/assistantReglages.ts';
import { signaler } from '../../../domaine/messages.ts';
import { succes, type Echec, type Resultat } from '../../../domaine/resultat.ts';
import { lireAppel, OUTIL_ACTION_PRODUIT, OUTIL_PRIX, OUTIL_PRODUIT, OUTIL_TAILLE } from '../../../assistant/outils.ts';
import { produitDeLaLecture, type LectureCatalogue } from '../../../assistant/catalogue.ts';
import type { TypeImage } from '../../../assistant/fournisseur.ts';
import type { EntreeDemande } from '../../../assistant/harnais.ts';

/** Poids maximal d'une capture, une fois décodée. */
export const TAILLE_MAX_IMAGE_OCTETS = 4 * 1024 * 1024;

/** Types d'image que les IA lisent toutes (`TypeImage`). */
const TYPES_IMAGE: readonly TypeImage[] = ['image/jpeg', 'image/png', 'image/webp'];

export type CorpsDemande = EntreeDemande & { demandePrecedente: number | null };

/** Revérification de la fiche éditée à l'écran : aucune IA, aucune ligne en base. */
export type CorpsControle = { proposition: PropositionBrouillon; demandePrecedente: number };
/** Étape 4 : revérification d'une fiche de réglage (le manager a touché « Confirmer » sur un champ proposé). */
export type CorpsControleReglage = { reglage: PropositionReglage; demandePrecedente: number };

export type CorpsIssue = {
  id: number;
  issue: Exclude<IssueDemande, 'remplacee' | 'hors_portee'>;
  champsCorriges: ChampCorrigeable[];
};

/** Issues que l'écran peut noter (« remplacee » et « hors_portee » sont posées par le serveur). */
const ISSUES_NOTABLES: readonly CorpsIssue['issue'][] = ['confirmee', 'confirmee_corrigee', 'abandonnee'];

type Objet = Record<string, unknown>;

function estObjet(v: unknown): v is Objet {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function invalide(champ: string): Echec {
  return signaler('ERR_SAISIE_INVALIDE', {}, { champ });
}

function tropLongue(champ: string): Echec {
  return signaler(
    'ERR_ASSISTANT_DEMANDE_TROP_LONGUE',
    { limiteTexte: LIMITE_TEXTE_ASSISTANT, limiteImages: LIMITE_IMAGES_ASSISTANT },
    { champ },
  );
}

function estEntierPositif(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}

/** Texte facultatif : absent ou null → '' ; autre chose qu'une chaîne → null (invalide). */
function texteFacultatif(v: unknown): string | null {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' ? v.trim() : null;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Octets d'un base64 bien formé, ou null s'il ne l'est pas. */
function octetsBase64(donnees: string): number | null {
  if (donnees.length === 0 || donnees.length % 4 !== 0 || !BASE64.test(donnees)) return null;
  const remplissage = donnees.endsWith('==') ? 2 : donnees.endsWith('=') ? 1 : 0;
  return (donnees.length / 4) * 3 - remplissage;
}

function lireImages(v: unknown): Resultat<CorpsDemande['images']> {
  if (v === undefined || v === null) return succes([]);
  if (!Array.isArray(v)) return invalide('images');
  if (v.length > LIMITE_IMAGES_ASSISTANT) return tropLongue('images');
  const images: CorpsDemande['images'] = [];
  for (const [i, image] of v.entries()) {
    if (!estObjet(image) || typeof image.mediaType !== 'string' || typeof image.donneesBase64 !== 'string') {
      return invalide(`images[${i}]`);
    }
    const mediaType = TYPES_IMAGE.find((t) => t === image.mediaType);
    if (mediaType === undefined) return tropLongue(`images[${i}].mediaType`);
    const octets = octetsBase64(image.donneesBase64);
    if (octets === null) return invalide(`images[${i}].donneesBase64`);
    if (octets > TAILLE_MAX_IMAGE_OCTETS) return tropLongue(`images[${i}].donneesBase64`);
    images.push({ mediaType, donneesBase64: image.donneesBase64 });
  }
  return succes(images);
}

/**
 * Corps du POST : { texte, images?, consigne?, precedente?, demandePrecedente? }.
 *  - rien à lire (ni texte, ni image, ni consigne) → ERR_CHAMP_OBLIGATOIRE ;
 *  - texte + consigne au-delà de LIMITE_TEXTE_ASSISTANT, plus de LIMITE_IMAGES_ASSISTANT
 *    images, image trop lourde ou d'un type non admis → ERR_ASSISTANT_DEMANDE_TROP_LONGUE ;
 *  - forme fausse, `precedente` qui ne passe pas `lireProposition`, `demandePrecedente`
 *    qui n'est pas un entier > 0 → ERR_SAISIE_INVALIDE.
 */
export function lireCorpsDemande(brut: unknown): Resultat<CorpsDemande> {
  if (!estObjet(brut)) return invalide('corps');
  const texte = texteFacultatif(brut.texte);
  if (texte === null) return invalide('texte');
  const consigneLue = texteFacultatif(brut.consigne);
  if (consigneLue === null) return invalide('consigne');
  const consigne = consigneLue === '' ? null : consigneLue;

  const images = lireImages(brut.images);
  if (!images.ok) return images;

  if (texte === '' && consigne === null && images.donnees.length === 0) {
    return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'discussion' }, { champ: 'texte' });
  }
  if (texte.length + (consigne?.length ?? 0) > LIMITE_TEXTE_ASSISTANT) return tropLongue('texte');

  let precedente: PropositionBrouillon | null = null;
  if (brut.precedente !== undefined && brut.precedente !== null) {
    const lue = lireProposition(brut.precedente);
    if (!lue.ok) return invalide('precedente');
    precedente = lue.proposition;
  }

  // Étape 4 : un réglage déjà proposé (« corriger par une phrase » sur une fiche de réglage).
  let precedenteReglage: PropositionReglage | null = null;
  if (brut.precedenteReglage !== undefined && brut.precedenteReglage !== null) {
    const lue = lirePropositionReglage(brut.precedenteReglage);
    if (!lue.ok) return invalide('precedenteReglage');
    precedenteReglage = lue.proposition;
  }

  let demandePrecedente: number | null = null;
  if (brut.demandePrecedente !== undefined && brut.demandePrecedente !== null) {
    if (!estEntierPositif(brut.demandePrecedente)) return invalide('demandePrecedente');
    demandePrecedente = brut.demandePrecedente;
  }

  return succes({ texte, images: images.donnees, consigne, precedente, precedenteReglage, demandePrecedente });
}

/** Vrai pour un corps de POST en mode « contrôle » : { controle: true, proposition, demandePrecedente }. */
export function estCorpsControle(brut: unknown): boolean {
  return estObjet(brut) && brut.controle === true;
}

/**
 * Corps du POST en mode contrôle (fiche modifiée à l'écran, revérifiée sans appeler l'IA) :
 * { controle: true, proposition, demandePrecedente }. La proposition est relue par
 * `lireProposition` comme celle de l'IA ; sa forme fausse, ou une `demandePrecedente`
 * qui n'est pas un entier > 0, → ERR_SAISIE_INVALIDE (champ `proposition` ou `demandePrecedente`).
 * Le texte, les images et la consigne n'ont pas leur place ici : refusés.
 */
export function lireCorpsControle(brut: unknown): Resultat<CorpsControle> {
  if (!estObjet(brut)) return invalide('corps');
  for (const k of Object.keys(brut)) {
    if (k !== 'controle' && k !== 'proposition' && k !== 'demandePrecedente') return invalide(k);
  }
  const lue = lireProposition(brut.proposition);
  if (!lue.ok) return invalide('proposition');
  if (!estEntierPositif(brut.demandePrecedente)) return invalide('demandePrecedente');
  return succes({ proposition: lue.proposition, demandePrecedente: brut.demandePrecedente });
}

/** Vrai pour un corps de contrôle qui porte un réglage : { controle: true, reglage, demandePrecedente }. */
export function estCorpsControleReglage(brut: unknown): boolean {
  return estCorpsControle(brut) && (brut as Objet).reglage !== undefined;
}

/**
 * Corps du contrôle d'un réglage : { controle: true, reglage, demandePrecedente }. Le réglage
 * est relu par `lirePropositionReglage` (une valeur fausse → ERR_SAISIE_INVALIDE sur « reglage ») ;
 * tout autre champ (texte, proposition…) est refusé.
 */
export function lireCorpsControleReglage(brut: unknown): Resultat<CorpsControleReglage> {
  if (!estObjet(brut)) return invalide('corps');
  for (const k of Object.keys(brut)) {
    if (k !== 'controle' && k !== 'reglage' && k !== 'demandePrecedente') return invalide(k);
  }
  const lue = lirePropositionReglage(brut.reglage);
  if (!lue.ok) return invalide('reglage');
  if (!estEntierPositif(brut.demandePrecedente)) return invalide('demandePrecedente');
  return succes({ reglage: lue.proposition, demandePrecedente: brut.demandePrecedente });
}

/**
 * Clés de la `precedente` relues contre le catalogue du jour : une ligne
 * catalogue dont la clé n'est pas dans la lecture → même refus qu'une
 * `precedente` mal formée (ERR_SAISIE_INVALIDE), rien ne part à l'IA.
 */
export function verifierClesPrecedente(
  precedente: PropositionBrouillon | null,
  lecture: LectureCatalogue,
  champ = 'precedente',
): Echec | null {
  if (precedente === null) return null;
  const inconnue = precedente.lignes.some((l) => l.type === 'catalogue' && produitDeLaLecture(lecture, l.produitId) === null);
  return inconnue ? invalide(champ) : null;
}

/**
 * Un réglage relu contre le catalogue du jour par LA MÊME fonction que l'outil de l'IA (`lireAppel`) :
 * clés connues, produit en vente (sauf « remettre » d'un produit ajouté retiré), taille réglable,
 * produit ajouté pour renommer ou retirer. Aucune seconde copie de la règle ; refus = ERR_SAISIE_INVALIDE.
 */
const OUTIL_DU_GENRE = {
  produit: OUTIL_PRODUIT,
  prix: OUTIL_PRIX,
  action_produit: OUTIL_ACTION_PRODUIT,
  taille: OUTIL_TAILLE,
} as const;

export function verifierClesReglage(reglage: PropositionReglage | null, lecture: LectureCatalogue, champ: string): Echec | null {
  if (reglage === null) return null;
  const { genre, ...entree } = reglage;
  const lu = lireAppel({ id: 'controle', nom: OUTIL_DU_GENRE[genre], entree }, lecture);
  return lu.ok ? null : invalide(champ);
}

/** Corps du PATCH : { id, issue, champsCorriges? } ; champs inconnus filtrés. ERR_SAISIE_INVALIDE sinon. */
export function lireCorpsIssue(brut: unknown): Resultat<CorpsIssue> {
  if (!estObjet(brut)) return invalide('corps');
  if (!estEntierPositif(brut.id)) return invalide('id');
  const issue = ISSUES_NOTABLES.find((i) => i === brut.issue);
  if (issue === undefined) return invalide('issue');
  return succes({ id: brut.id, issue, champsCorriges: lireChampsCorriges(brut.champsCorriges) });
}
