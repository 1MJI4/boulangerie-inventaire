'use client';

// src/components/assistant/useAssistantDisponible.ts
//
// L'assistant du manager est-il configuré sur le serveur (GET /api/assistant →
// { disponible }) ? Demandé seulement par le profil Manager, et retenu dans la
// mémoire de session avec l'état de l'appareil manager (reconnu ou non) au moment
// de la réponse : quand cet état change, ou quand une demande répond
// ERR_ASSISTANT_RESERVE_MANAGER, la réponse retenue est redemandée. En attendant
// la nouvelle réponse, l'ancienne reste affichée (l'écran ne se recharge pas).
// Tant qu'on ne sait rien : non — l'entrée « Assistant » n'apparaît pas si la clé
// est absente. Tablettes des vendeurs, pâtissier, boulanger : aucun appel.
// Propriétaire : `design-ux`.

import { useEffect, useSyncExternalStore } from 'react';
import { useProfil } from '@/components/ProfilAppareil';
import { useAppareilManager } from '@/components/AppareilManager';

const CLE_DISPONIBLE = 'boulangerie:assistant:disponible';

/** 'inconnu' : pas encore de réponse ; 'echec' : réseau ou réponse illisible (redemandé). */
export type EtatDisponibilite = 'inconnu' | 'oui' | 'non' | 'echec';

/** État de l'appareil manager (`useAppareilManager().etat`) au moment de la réponse. */
type EtatAppareil = 'oui' | 'non' | 'inconnu';

let etat: EtatDisponibilite = 'inconnu';
/** État de l'appareil quand la réponse retenue a été donnée ; null = réponse à redemander. */
let appareilDeLaReponse: EtatAppareil | null = null;
/** Dernier état de l'appareil vu par un écran (pour redemander hors d'un écran). */
let dernierAppareilVu: EtatAppareil = 'inconnu';
let lueEnSession = false;
let enCours = false;
const abonnes = new Set<() => void>();

function lire(): EtatDisponibilite {
  if (!lueEnSession) {
    lueEnSession = true;
    try {
      const v = JSON.parse(window.sessionStorage.getItem(CLE_DISPONIBLE) ?? 'null') as {
        valeur?: unknown;
        appareil?: unknown;
      } | null;
      if (v && (v.valeur === 'oui' || v.valeur === 'non') && (v.appareil === 'oui' || v.appareil === 'non' || v.appareil === 'inconnu')) {
        etat = v.valeur;
        appareilDeLaReponse = v.appareil;
      }
    } catch {
      /* navigation privée ou valeur illisible : on redemandera */
    }
  }
  return etat;
}

function definir(suivant: EtatDisponibilite, appareil: EtatAppareil) {
  etat = suivant;
  try {
    if (suivant === 'oui' || suivant === 'non') {
      appareilDeLaReponse = appareil;
      window.sessionStorage.setItem(CLE_DISPONIBLE, JSON.stringify({ valeur: suivant, appareil }));
    } else {
      appareilDeLaReponse = null;
      window.sessionStorage.removeItem(CLE_DISPONIBLE);
    }
  } catch {
    /* retenu au moins pour la page */
  }
  abonnes.forEach((f) => f());
}

function abonner(f: () => void) {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

async function demander(appareil: EtatAppareil) {
  if (enCours) return;
  enCours = true;
  try {
    const r = await fetch('/api/assistant', { cache: 'no-store' });
    const corps = (r.ok ? await r.json() : null) as { disponible?: unknown } | null;
    definir(corps && typeof corps.disponible === 'boolean' ? (corps.disponible ? 'oui' : 'non') : 'echec', appareil);
  } catch {
    definir('echec', appareil);
  } finally {
    enCours = false;
  }
}

/** La réponse retenue est à redemander (l'ancienne reste affichée jusque-là). */
function aRedemander(appareil: EtatAppareil): boolean {
  const e = lire();
  if (e === 'inconnu' || e === 'echec') return true;
  if (appareilDeLaReponse === null) return true;
  // Appareil pas encore connu (chargement) : rien à comparer.
  return appareil !== 'inconnu' && appareil !== appareilDeLaReponse;
}

/**
 * Une demande a répondu ERR_ASSISTANT_RESERVE_MANAGER : la réponse retenue n'est
 * plus sûre. Elle est oubliée de la mémoire de session et redemandée aussitôt ;
 * la valeur affichée ne change qu'à la nouvelle réponse.
 */
export function oublierDisponibilite() {
  appareilDeLaReponse = null;
  try {
    window.sessionStorage.removeItem(CLE_DISPONIBLE);
  } catch {
    /* rien à oublier */
  }
  void demander(dernierAppareilVu);
}

/** État détaillé (la page /assistant attend la réponse avant de dire « indisponible »). */
export function useDisponibiliteAssistant(): EtatDisponibilite {
  const { profil } = useProfil();
  const { etat: appareil } = useAppareilManager();
  const manager = profil === 'manager';
  const valeur = useSyncExternalStore(abonner, lire, () => 'inconnu' as const);
  useEffect(() => {
    if (!manager) return;
    dernierAppareilVu = appareil;
    const relancer = () => {
      if (aRedemander(appareil)) void demander(appareil);
    };
    relancer();
    // Pas de réseau au premier essai : redemandé au retour du réseau.
    window.addEventListener('online', relancer);
    return () => window.removeEventListener('online', relancer);
  }, [manager, appareil]);
  return manager ? valeur : 'non';
}

/** L'entrée « Assistant » est-elle à montrer ? false tant qu'on ne sait pas. */
export function useAssistantDisponible(): boolean {
  return useDisponibiliteAssistant() === 'oui';
}
