'use client';

// src/components/assistant/useCalendrierFiche.ts
//
// Le calendrier du magasin (jours fermés, heures d'ouverture : des DONNÉES, GET
// /api/calendrier, comme le formulaire de commande), lu au premier besoin — quand
// le manager touche le jour ou l'heure de la fiche — puis gardé. Une panne reste
// un refus à montrer avec « Réessayer », jamais un message technique.
// Propriétaire : `design-ux`.

import { useCallback, useRef, useState } from 'react';
import { echecReseau, lireReponse, type ContexteCalendrier } from '@/components/commande/modele';
import type { Echec } from '@/domaine/resultat';

export function useCalendrierFiche() {
  const [cal, setCal] = useState<ContexteCalendrier | null>(null);
  const [refus, setRefus] = useState<Echec | null>(null);
  const enCours = useRef(false);

  const charger = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    setRefus(null);
    try {
      const r = await lireReponse<ContexteCalendrier>(await fetch('/api/calendrier', { cache: 'no-store' }));
      if (r.ok) setCal(r.donnees);
      else setRefus(r);
    } catch {
      const e = echecReseau();
      if (!e.ok) setRefus(e);
    } finally {
      enCours.current = false;
    }
  }, []);

  return { cal, refus, charger };
}
