// src/components/assistant/images.ts
//
// Captures d'écran envoyées à l'assistant du manager (12/12/2026) : les réglages
// et les décisions de la réduction faite dans le navigateur avant l'envoi.
// Propriétaire : `design-ux`. Fonctions pures, testées par `node --test` ; le
// dessin sur une toile est dans `reduireCapture.ts`.
//
// Pourquoi : le proxy de Next coupe les corps de requête à 10 Mo, et une capture
// d'iPhone pèse souvent 3 à 5 Mo. Chaque image est réduite (plus grand côté 1568 px,
// JPEG) jusqu'à peser au plus POIDS_MAX_IMAGE_ASSISTANT_OCTETS : quatre images et
// le texte le plus long tiennent alors largement. Une image qui ne descend pas sous
// ce poids après tous les essais est refusée, avec un message clair.

import type { Echec } from '../../domaine/resultat.ts';
import { signaler } from '../../domaine/messages.ts';

const MO = 1024 * 1024;

/** Plus grand côté d'une capture envoyée à l'assistant (taille lue au mieux par l'IA). */
export const COTE_MAX_IMAGE_ASSISTANT = 1568;

/**
 * Poids maximal d'une capture réduite. En Mo entiers : le message de refus
 * l'annonce (« plus de 1 Mo »). Quatre fois ce poids, en base64, plus le texte,
 * restent loin de la coupure de 10 Mo.
 */
export const POIDS_MAX_IMAGE_ASSISTANT_OCTETS = 1 * MO;

/**
 * Essais successifs, du plus fidèle au plus léger : on garde le premier qui
 * passe sous le poids maximal. Une capture de discussion passe au premier essai.
 */
export const ESSAIS_REDUCTION: readonly { cote: number; qualite: number }[] = [
  { cote: COTE_MAX_IMAGE_ASSISTANT, qualite: 0.85 },
  { cote: COTE_MAX_IMAGE_ASSISTANT, qualite: 0.7 },
  { cote: COTE_MAX_IMAGE_ASSISTANT, qualite: 0.55 },
  { cote: 1200, qualite: 0.55 },
  { cote: 1000, qualite: 0.5 },
];

/** Type des images réduites (accepté par le serveur, lu par toutes les IA). */
export const TYPE_IMAGE_REDUITE = 'image/jpeg';

/** Une image réduite peut partir : non vide, au plus du poids maximal. */
export function imageAssezLegere(octets: number): boolean {
  return octets > 0 && octets <= POIDS_MAX_IMAGE_ASSISTANT_OCTETS;
}

/**
 * Poids approché (majoré) du corps JSON d'une demande : texte (UTF-8, 4 octets au
 * pire par caractère) + images en base64. Sert à prouver que les réglages tiennent
 * sous la coupure du proxy.
 */
export function tailleDemandeOctets(caracteres: number, imagesOctets: readonly number[]): number {
  const base64 = imagesOctets.reduce((total, o) => total + Math.ceil(o / 3) * 4, 0);
  return caracteres * 4 + base64;
}

/** Capture qui reste trop lourde après tous les essais. */
export function refusImageTropLourde(): Echec {
  return signaler('ERR_PHOTO_TROP_LOURDE', { maxMo: Math.round(POIDS_MAX_IMAGE_ASSISTANT_OCTETS / MO) }, { champ: 'images' });
}

/** Fichier que le navigateur ne sait pas lire (HEIC sur certains appareils, fichier abîmé, pas une image). */
export function refusImageIllisible(): Echec {
  return signaler('ERR_FORMAT_PHOTO', {}, { champ: 'images' });
}
