// src/domaine/photosClient.ts
//
// Photo du client reçue DANS la commande (propriétaire, 29/11/2026).
//
// Avant : le client envoyait sa photo au numéro WhatsApp du magasin, et il
// fallait la rechercher puis la recouper avec la commande. Maintenant, la
// tablette ouvre un « dépôt » : un QR code (client au comptoir) ou un lien à
// envoyer (commande au téléphone / WhatsApp). Le client y dépose sa photo
// depuis son téléphone, sans compte ni application ; elle arrive dans la
// commande.
//
// Ce fichier porte les règles — durées, nombre de photos, effacement. Fonctions
// pures : ni base, ni disque, ni horloge (l'appelant donne l'heure).

import { decalerJours } from './calendrier.ts';
import { signaler } from './messages.ts';
import { succes, type Resultat } from './resultat.ts';
import type { DateISO } from './types.ts';

/**
 * MIS EN PAUSE par le propriétaire (29/11/2026, après un premier essai) : « on
 * retire le QR code photo pour l'instant, peut-être plus tard ». Tant que c'est
 * `false` : plus aucun bouton pour demander une photo, plus aucun dépôt ouvert,
 * et tout lien déjà donné répond « ce lien n'est plus valable ». Les photos
 * déjà reçues restent visibles sur la fiche (et s'effacent comme prévu).
 * Pour le remettre : passer à `true`, rien d'autre.
 */
export const PHOTOS_CLIENT_ACTIVES: boolean = false;

/** QR code montré au comptoir : le client est là, le dépôt se referme vite. */
export const DUREE_DEPOT_COMPTOIR_MINUTES = 30;
/** Lien envoyé par message : le client n'a pas forcément la photo sous la main. */
export const DUREE_DEPOT_LIEN_HEURES = 48;
/** Généralement une photo ; plusieurs acceptées, mais pas sans fin (lien public). */
export const PHOTOS_MAX_PAR_DEPOT = 6;
/**
 * Décision du propriétaire (29/11/2026) : la photo est effacée après une semaine.
 * HYPOTHÈSE À VALIDER : la semaine se compte à partir du jour de RETRAIT (une
 * photo effacée avant que le gâteau soit fait ne servirait à rien) ; pour une
 * photo jamais rattachée à une commande, à partir du jour où elle a été reçue.
 */
export const JOURS_AVANT_EFFACEMENT_PHOTO = 7;

export const MODES_DEPOT = ['comptoir', 'lien'] as const;
export type ModeDepot = (typeof MODES_DEPOT)[number];
export const estModeDepot = (v: unknown): v is ModeDepot => (MODES_DEPOT as readonly unknown[]).includes(v);

/** Jeton du lien public : 32 caractères hexadécimaux tirés au hasard par le serveur. */
export const estJetonDepot = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);

/** Instant (ms) où le dépôt se referme. */
export function echeanceDepot(mode: ModeDepot, maintenantMs: number): number {
  return mode === 'lien'
    ? maintenantMs + DUREE_DEPOT_LIEN_HEURES * 60 * 60 * 1000
    : maintenantMs + DUREE_DEPOT_COMPTOIR_MINUTES * 60 * 1000;
}

/**
 * Règle : un dépôt refermé n'accepte plus rien — et aucun dépôt n'est ouvert
 * tant que la réception des photos est en pause (`actif`).
 * Niveau : BLOQUANT ERR_LIEN_PHOTO_EXPIRE — le message dit au client quoi faire
 * (demander un nouveau code au magasin).
 */
export function validerDepotOuvert(expireLeMs: number, maintenantMs: number, actif: boolean = PHOTOS_CLIENT_ACTIVES): Resultat<true> {
  if (!actif || !Number.isFinite(expireLeMs) || maintenantMs >= expireLeMs) {
    return signaler('ERR_LIEN_PHOTO_EXPIRE', {}, { champ: 'lien' });
  }
  return succes(true);
}

/**
 * Règle : au plus PHOTOS_MAX_PAR_DEPOT photos par dépôt.
 * Niveau : BLOQUANT ERR_TROP_DE_PHOTOS. Donne le nombre de places restantes.
 */
export function validerPlacePhoto(dejaRecues: number): Resultat<number> {
  if (!Number.isInteger(dejaRecues) || dejaRecues < 0 || dejaRecues >= PHOTOS_MAX_PAR_DEPOT) {
    return signaler('ERR_TROP_DE_PHOTOS', { max: PHOTOS_MAX_PAR_DEPOT }, { champ: 'image' });
  }
  return succes(PHOTOS_MAX_PAR_DEPOT - dejaRecues);
}

/**
 * Dernier jour de référence dont les photos sont déjà à effacer : tout dépôt
 * dont le jour de référence (retrait de la commande, sinon réception) est
 * STRICTEMENT avant ce jour est effacé.
 */
export function limiteEffacementPhotos(aujourdhui: DateISO): DateISO {
  return decalerJours(aujourdhui, -JOURS_AVANT_EFFACEMENT_PHOTO);
}

/** La photo doit-elle être effacée aujourd'hui ? `retraitLe` null = jamais rattachée à une commande. */
export function photoAEffacer(photo: { retraitLe: DateISO | null; recueLe: DateISO }, aujourdhui: DateISO): boolean {
  return (photo.retraitLe ?? photo.recueLe) < limiteEffacementPhotos(aujourdhui);
}
