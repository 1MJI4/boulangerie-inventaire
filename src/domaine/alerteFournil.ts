// src/domaine/alerteFournil.ts
//
// R79 — « Fournil à modifier » (décision du propriétaire, 03/12/2026).
// Une commande prise, modifiée ou annulée APRÈS 13h, à retirer LE JOUR MÊME ou
// LE LENDEMAIN, et qui change ce que le fournil doit sortir (produits reliés
// par src/catalogue/basesFournil.ts), prévient le manager en URGENCE : à cette
// heure-là ses prévisions sont faites, la commande n'y est pas.
//
// R86 (propriétaire, 15/12/2026) — dès que le TICKET DU FOURNIL EST IMPRIMÉ pour une
// journée, toute commande qui le change alerte aussi, quelle que soit l'heure et même
// pour un retrait plus lointain : le papier ne se met pas à jour tout seul.
//
//  - Tous les produits reliés au fournil, pas seulement le rayon Viennoiserie.
//  - AUCUNE tolérance : même 1 couque alerte (la tolérance de 9 pièces ne vaut
//    que pour le préremplissage des prévisions, pas pour l'alerte).
//  - Une baisse ou une annulation alerte aussi (« − 30 Croissant »), sinon le
//    fournil produit pour rien.
//  - L'alerte reste « à traiter » jusqu'à ce que le manager dise « C'est corrigé » ;
//    sans réponse, elle est renvoyée une fois, à 20h le jour même (propriétaire, 03/12/2026).
//
// Fonctions pures : l'instant est donné par l'appelant (heure de Bruxelles).
// Aucun nom de client (RGPD, comme les autres notifications). LOI 2 : pièces.
// Propriétaire : agent `regles-metier` (quand), `gestion-erreurs` (comment).

import type { PartCommandee } from './commandesFournil.ts';
import type { Notification } from './notifications.ts';
import { ecartJours } from './retard.ts';

/** Heure à partir de laquelle une commande alerte (minutes depuis minuit) : 13h. Réglage, jamais en dur dans un écran. */
export const HEURE_ALERTE_FOURNIL_MINUTES = 13 * 60;
/** Heure de la relance d'une alerte restée sans « C'est corrigé » (minutes depuis minuit) : 20h. */
export const HEURE_RELANCE_FOURNIL_MINUTES = 20 * 60;
/** Une relance manquée (serveur arrêté) n'est plus envoyée passé ce délai : elle serait périmée. */
const PEREMPTION_RELANCE_MINUTES = 60;

/** Page ouverte au toucher : les prévisions de la journée concernée. */
export function urlPrevisions(journee: string): string {
  return `/saisie-prevue?journee=${journee}`;
}

/** Ce qu'une commande change pour un produit du fournil : pièces en plus (positif) ou en moins (négatif). */
export type EcartFournil = { fournil: string; pieces: number };

/**
 * L'alerte est-elle due pour cette journée de retrait ? Après 13h, pour un retrait le
 * jour même ou le lendemain (au-delà, les prévisions ne sont pas encore faites : les
 * commandes s'y préremplissent). Ticket du fournil déjà imprimé (`ticketImprime`, R86) :
 * à toute heure, pour toute journée qui n'est pas passée.
 */
export function alerteFournilDue(
  maintenant: { date: string; minutes: number },
  journee: string,
  ticketImprime = false,
  heureMinutes: number = HEURE_ALERTE_FOURNIL_MINUTES,
): boolean {
  const ecart = ecartJours(journee.slice(0, 10), maintenant.date);
  if (ticketImprime && ecart >= 0) return true;
  if (maintenant.minutes < heureMinutes) return false;
  return ecart === 0 || ecart === 1;
}

/**
 * Différence entre la part d'une commande avant et après l'écriture, par produit
 * du fournil. Création : `avant` vide. Annulation : `apres` vide. Les produits
 * dont la quantité ne change pas sont absents.
 */
export function ecartsFournil(avant: readonly PartCommandee[], apres: readonly PartCommandee[]): EcartFournil[] {
  const noms = [...new Set([...apres.map((p) => p.fournil), ...avant.map((p) => p.fournil)])];
  const de = (liste: readonly PartCommandee[], nom: string) => liste.find((p) => p.fournil === nom)?.pieces ?? 0;
  return noms.map((fournil) => ({ fournil, pieces: de(apres, fournil) - de(avant, fournil) })).filter((e) => e.pieces !== 0);
}

/** « + 30 Croissant, − 12 Couque au chocolat ». */
export function texteEcarts(ecarts: readonly EcartFournil[]): string {
  return ecarts.map((e) => `${e.pieces > 0 ? '+' : '−'} ${Math.abs(e.pieces)} ${e.fournil}`).join(', ');
}

/** « aujourd’hui », « demain », sinon « le 05/12 ». */
export function jourEnClair(journee: string, aujourdhui: string): string {
  const iso = journee.slice(0, 10);
  const ecart = ecartJours(iso, aujourdhui);
  if (ecart === 0) return 'aujourd’hui';
  if (ecart === 1) return 'demain';
  return `le ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export type AlerteFournil = {
  id: number;
  numero: string;
  /** « AAAA-MM-JJ » : jour du retrait = journée du fournil. */
  journee: string;
  ecarts: readonly EcartFournil[];
  /** « AAAA-MM-JJ » (Bruxelles) : jour où la commande a été prise, modifiée ou annulée. Absent : inconnu. */
  priseLe?: string;
};

/**
 * Commande prise le jour même de son retrait (propriétaire, 19/12/2026). Le ticket du jour
 * sort avant l'ouverture : toute commande du jour même arrive donc « après le ticket ».
 * L'alerte est GARDÉE, mais elle dit « prise aujourd’hui pour aujourd’hui » et ne parle
 * plus du ticket (le fournil a déjà travaillé avec, le réimprimer n'apporte rien).
 */
export function commandeDuJourMeme(a: Pick<AlerteFournil, 'journee' | 'priseLe'>): boolean {
  return a.priseLe !== undefined && a.priseLe === a.journee.slice(0, 10);
}

/** La phrase de l'alerte, la même sur la notification, le bandeau et la feuille. */
export function phraseAlerteFournil(a: Pick<AlerteFournil, 'numero' | 'journee' | 'ecarts' | 'priseLe'>, aujourdhui: string): string {
  const quand = commandeDuJourMeme(a) && a.priseLe === aujourdhui ? ' prise aujourd’hui' : '';
  return `Commande n° ${a.numero}${quand} pour ${jourEnClair(a.journee, aujourdhui)} : ${texteEcarts(a.ecarts)}.`;
}

/** `ticketImprime` : la commande est arrivée après le ticket du fournil (R86) — il faut aussi le réimprimer. */
export function notifFournilAModifier(
  a: AlerteFournil,
  aujourdhui: string,
  { relance = false, ticketImprime = false }: { relance?: boolean; ticketImprime?: boolean } = {},
): Notification {
  const jourMeme = commandeDuJourMeme(a);
  const ticket = ticketImprime && !jourMeme;
  const sujet = jourMeme ? 'Commande prise aujourd’hui pour aujourd’hui' : ticket ? 'Commande après le ticket' : 'Fournil à modifier';
  return {
    type: 'fournil_a_modifier',
    cle: `fournil:${a.id}${relance ? ':relance' : ''}`,
    titre: `${relance ? 'RAPPEL' : 'URGENT'} — ${sujet}`,
    corps: `${phraseAlerteFournil(a, aujourdhui)} ${
      ticket
        ? 'Le ticket du fournil est déjà imprimé : touchez pour corriger, puis réimprimez-le.'
        : 'Touchez pour corriger les prévisions.'
    }`,
    url: urlPrevisions(a.journee.slice(0, 10)),
    urgente: true,
  };
}

/**
 * La relance est-elle due ? Une seule fois, à 20h le jour où l'alerte est née, si
 * personne n'a répondu. Une alerte née à 20h ou après n'est pas relancée (elle vient
 * de partir). `creeA` et `maintenant` : heure de Bruxelles.
 */
export function relanceFournilDue(
  a: { creeA: { date: string; minutes: number }; relanceLe: Date | null; traiteeLe: Date | null },
  maintenant: { date: string; minutes: number },
  heureMinutes: number = HEURE_RELANCE_FOURNIL_MINUTES,
): boolean {
  if (a.traiteeLe !== null || a.relanceLe !== null) return false;
  if (a.creeA.date !== maintenant.date || a.creeA.minutes >= heureMinutes) return false;
  return maintenant.minutes >= heureMinutes && maintenant.minutes < heureMinutes + PEREMPTION_RELANCE_MINUTES;
}
