'use client';

// src/components/alertes/AlerteGarage.tsx
//
// R80 (propriétaire, 04/12/2026) — tablette des vendeurs. Le manager a touché
// « Garage » : sirène courte, la tablette dit « Fermez le garage, s'il vous
// plaît », et une alerte rouge reste au premier plan avec UN seul bouton,
// « J'ai appuyé ». Sans réponse, la voix répète chaque minute. Rien n'est bloqué.

import { useCallback, useEffect, useState } from 'react';
import {
  BOUTON_GARAGE_VENDEUR,
  CONSIGNE_GARAGE,
  PHRASE_GARAGE,
  RELANCE_VOIX_GARAGE_SECONDES,
  type AlerteGarage as Alerte,
} from '@/domaine/garage';
import { deverrouillerAudio, direPhrase, jouerAlarme } from './sirene';

/** Le garage n'attend pas : on relit souvent. */
const INTERVALLE_MS = 10_000;
/** La sirène courte dure un peu moins de 3 s ; la voix passe juste après. */
const ATTENTE_VOIX_MS = 3_000;

export function AlerteGarage() {
  const [alerte, setAlerte] = useState<Alerte | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      const r = await fetch('/api/garage', { cache: 'no-store' });
      if (!r.ok) return;
      const d = (await r.json()) as { active?: Alerte | null };
      setAlerte(d.active ?? null);
    } catch {
      /* réseau faible : on garde ce qui est affiché */
    }
  }, []);

  useEffect(() => {
    // Premier toucher : le navigateur autorise le son.
    const debloquer = () => deverrouillerAudio();
    window.addEventListener('pointerdown', debloquer, { once: true });
    const premier = setTimeout(() => void charger(), 0);
    const tic = setInterval(() => {
      if (document.visibilityState === 'visible') void charger();
    }, INTERVALLE_MS);
    const auReveil = () => {
      if (document.visibilityState === 'visible') void charger();
    };
    document.addEventListener('visibilitychange', auReveil);
    return () => {
      window.removeEventListener('pointerdown', debloquer);
      clearTimeout(premier);
      clearInterval(tic);
      document.removeEventListener('visibilitychange', auReveil);
    };
  }, [charger]);

  // Nouvelle demande : sirène puis voix, tout de suite ; puis chaque minute sans réponse.
  const id = alerte?.id ?? null;
  useEffect(() => {
    if (id === null) return;
    let voix: ReturnType<typeof setTimeout> | undefined;
    const annoncer = () => {
      jouerAlarme(false);
      voix = setTimeout(() => direPhrase(PHRASE_GARAGE), ATTENTE_VOIX_MS);
    };
    annoncer();
    const relance = setInterval(annoncer, RELANCE_VOIX_GARAGE_SECONDES * 1000);
    return () => {
      clearInterval(relance);
      clearTimeout(voix);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [id]);

  const appuye = async () => {
    if (!alerte) return;
    setOccupe(true);
    setErreur(null);
    try {
      const r = await fetch('/api/garage', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: alerte.id }),
      });
      if (!r.ok) throw new Error();
      setAlerte(null);
    } catch {
      setErreur(`Pas enregistré : vérifiez la connexion, puis touchez de nouveau « ${BOUTON_GARAGE_VENDEUR} ».`);
    } finally {
      setOccupe(false);
    }
  };

  if (!alerte) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="sans-impression fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-[60] mx-auto max-w-xl rounded-2xl bg-bloquant-plein p-4 text-bloquant-plein-texte shadow-lg"
    >
      <p className="text-xl font-bold leading-snug text-pretty">{PHRASE_GARAGE}</p>
      <p className="mt-1 text-base">{CONSIGNE_GARAGE}</p>
      {erreur ? <p className="mt-2 text-sm font-medium">{erreur}</p> : null}
      <button
        type="button"
        disabled={occupe}
        onClick={() => void appuye()}
        className="mt-3 min-h-14 w-full rounded-xl bg-white px-4 text-lg font-semibold text-ink disabled:opacity-60"
      >
        {BOUTON_GARAGE_VENDEUR}
      </button>
    </div>
  );
}
