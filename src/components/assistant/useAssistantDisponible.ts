'use client';

// src/components/assistant/useAssistantDisponible.ts
//
// L'assistant du manager est-il configuré sur le serveur (GET /api/assistant →
// { disponible }) ? Demandé seulement par le profil Manager, une fois par session
// (réponse retenue dans la mémoire de session). Tant qu'on ne sait pas : non —
// l'entrée « Assistant » n'apparaît pas si la clé est absente. Tablettes des
// vendeurs, pâtissier, boulanger : aucun appel, rien de nouveau.
// Propriétaire : `design-ux`.

import { useEffect, useSyncExternalStore } from 'react';
import { useProfil } from '@/components/ProfilAppareil';

const CLE_DISPONIBLE = 'boulangerie:assistant:disponible';

/** 'inconnu' : pas encore de réponse ; 'echec' : réseau ou réponse illisible (redemandé au prochain écran). */
export type EtatDisponibilite = 'inconnu' | 'oui' | 'non' | 'echec';

let etat: EtatDisponibilite = 'inconnu';
let lueEnSession = false;
let enCours = false;
const abonnes = new Set<() => void>();

function lire(): EtatDisponibilite {
  if (!lueEnSession) {
    lueEnSession = true;
    try {
      const v = window.sessionStorage.getItem(CLE_DISPONIBLE);
      if (v === 'oui' || v === 'non') etat = v;
    } catch {
      /* navigation privée : on redemandera */
    }
  }
  return etat;
}

function definir(suivant: EtatDisponibilite) {
  etat = suivant;
  if (suivant === 'oui' || suivant === 'non') {
    try {
      window.sessionStorage.setItem(CLE_DISPONIBLE, suivant);
    } catch {
      /* retenu au moins pour la page */
    }
  }
  abonnes.forEach((f) => f());
}

function abonner(f: () => void) {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

async function demander() {
  if (enCours) return;
  enCours = true;
  try {
    const r = await fetch('/api/assistant', { cache: 'no-store' });
    const corps = (r.ok ? await r.json() : null) as { disponible?: unknown } | null;
    definir(corps && typeof corps.disponible === 'boolean' ? (corps.disponible ? 'oui' : 'non') : 'echec');
  } catch {
    definir('echec');
  } finally {
    enCours = false;
  }
}

/** État détaillé (la page /assistant attend la réponse avant de dire « indisponible »). */
export function useDisponibiliteAssistant(): EtatDisponibilite {
  const { profil } = useProfil();
  const manager = profil === 'manager';
  const valeur = useSyncExternalStore(abonner, lire, () => 'inconnu' as const);
  useEffect(() => {
    if (!manager) return;
    const relancer = () => {
      const e = lire();
      if (e === 'inconnu' || e === 'echec') void demander();
    };
    relancer();
    // Pas de réseau au premier essai : redemandé au retour du réseau.
    window.addEventListener('online', relancer);
    return () => window.removeEventListener('online', relancer);
  }, [manager]);
  return manager ? valeur : 'non';
}

/** L'entrée « Assistant » est-elle à montrer ? false tant qu'on ne sait pas. */
export function useAssistantDisponible(): boolean {
  return useDisponibiliteAssistant() === 'oui';
}
