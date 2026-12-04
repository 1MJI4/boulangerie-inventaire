'use client';

// src/components/alertes/BoutonGarage.tsx
//
// R80 (propriétaire, 04/12/2026) — profil manager : un bouton « Garage » dans la
// barre du haut de tous ses écrans. Un toucher prévient les vendeurs (voix +
// alerte). Le bouton dit ensuite où on en est : « Vendeurs prévenus… », puis
// « Fermé · 14h32 » quand un vendeur a touché « J'ai appuyé ».

import { useCallback, useEffect, useState } from 'react';
import { etatBoutonGarage, type AlerteGarage } from '@/domaine/garage';

const INTERVALLE_MS = 10_000;

function heure(iso: string): string {
  return new Date(iso)
    .toLocaleTimeString('fr-BE', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' })
    .replace(':', 'h');
}

export function BoutonGarage() {
  const [derniere, setDerniere] = useState<AlerteGarage | null>(null);
  const [maintenant, setMaintenant] = useState<Date | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);

  const recevoir = (d: { derniere?: AlerteGarage | null }) => {
    setDerniere(d.derniere ?? null);
    setMaintenant(new Date());
  };

  const charger = useCallback(async () => {
    try {
      const r = await fetch('/api/garage', { cache: 'no-store' });
      if (r.ok) recevoir((await r.json()) as { derniere?: AlerteGarage | null });
    } catch {
      /* réseau faible : on garde ce qui est affiché */
    }
  }, []);

  useEffect(() => {
    const premier = setTimeout(() => void charger(), 0);
    const tic = setInterval(() => {
      if (document.visibilityState === 'visible') void charger();
    }, INTERVALLE_MS);
    return () => {
      clearTimeout(premier);
      clearInterval(tic);
    };
  }, [charger]);

  const prevenir = async () => {
    setOccupe(true);
    setErreur(false);
    try {
      const r = await fetch('/api/garage', { method: 'POST' });
      if (!r.ok) throw new Error();
      recevoir((await r.json()) as { derniere?: AlerteGarage | null });
    } catch {
      setErreur(true);
    } finally {
      setOccupe(false);
    }
  };

  const etat = maintenant ? etatBoutonGarage(derniere, maintenant) : { etat: 'repos' as const };
  const envoyee = etat.etat === 'envoyee';

  let texte = 'Garage';
  if (occupe) texte = 'Envoi…';
  else if (erreur) texte = 'Pas envoyé — retoucher';
  else if (etat.etat === 'envoyee') texte = 'Vendeurs prévenus…';
  else if (etat.etat === 'vue') texte = `Fermé · ${heure(etat.vuLe)}`;
  else if (etat.etat === 'sans_reponse') texte = 'Sans réponse — retoucher';

  return (
    <button
      type="button"
      disabled={occupe || envoyee}
      onClick={() => void prevenir()}
      title="Demander aux vendeurs de fermer le garage"
      aria-live="polite"
      className={`ml-auto flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold ${
        etat.etat === 'vue' && !erreur && !occupe
          ? 'bg-segment-fond text-ink'
          : 'bg-bloquant-plein text-bloquant-plein-texte'
      } ${envoyee ? 'opacity-80' : ''}`}
    >
      {texte}
    </button>
  );
}
