// src/domaine/garage.ts
//
// R80 (propriétaire, 04/12/2026) — « Fermez le garage ». Le manager touche un
// bouton ; les tablettes des vendeurs disent la phrase à voix haute et affichent
// une alerte avec UN seul bouton, « J'ai appuyé ». Pas de capteur pour l'instant.
// Rien n'est bloqué (LOI 8, avertissement). Fonctions pures, testées.

/** Sans « J'ai appuyé », l'alerte s'éteint seule après ce délai. */
export const DUREE_ALERTE_GARAGE_MINUTES = 30;
/** Tant que personne n'a répondu, la voix répète à cet intervalle. */
export const RELANCE_VOIX_GARAGE_SECONDES = 60;
/** Le manager voit « Fermé à 14h32 » pendant ce délai après la réponse. */
export const RETOUR_MANAGER_GARAGE_MINUTES = 10;

/** Dit à voix haute et écrit en titre de l'alerte. */
export const PHRASE_GARAGE = 'Fermez le garage, s’il vous plaît.';
export const CONSIGNE_GARAGE = 'Appuyez sur le bouton pour fermer le garage.';
export const BOUTON_GARAGE_VENDEUR = 'J’ai appuyé';

/** Dates au format ISO (telles qu'elles voyagent entre serveur et tablette). */
export type AlerteGarage = { id: number; creeLe: string; vuLe: string | null };

/** L'alerte sonne encore : personne n'a répondu et elle n'a pas expiré. */
export function alerteGarageActive(a: Pick<AlerteGarage, 'creeLe' | 'vuLe'> | null, maintenant: Date): boolean {
  if (!a || a.vuLe) return false;
  const age = maintenant.getTime() - new Date(a.creeLe).getTime();
  return age < DUREE_ALERTE_GARAGE_MINUTES * 60_000;
}

export type EtatBoutonGarage =
  | { etat: 'repos' }
  | { etat: 'envoyee' }
  | { etat: 'vue'; vuLe: string }
  | { etat: 'sans_reponse' };

/** Ce que le bouton du manager montre, d'après la dernière demande. */
export function etatBoutonGarage(derniere: AlerteGarage | null, maintenant: Date): EtatBoutonGarage {
  if (!derniere) return { etat: 'repos' };
  if (alerteGarageActive(derniere, maintenant)) return { etat: 'envoyee' };
  const retour = RETOUR_MANAGER_GARAGE_MINUTES * 60_000;
  if (derniere.vuLe) {
    return maintenant.getTime() - new Date(derniere.vuLe).getTime() < retour ? { etat: 'vue', vuLe: derniere.vuLe } : { etat: 'repos' };
  }
  // Expirée sans réponse : le manager le voit, puis le bouton revient au repos.
  const fin = new Date(derniere.creeLe).getTime() + DUREE_ALERTE_GARAGE_MINUTES * 60_000;
  return maintenant.getTime() - fin < retour ? { etat: 'sans_reponse' } : { etat: 'repos' };
}
