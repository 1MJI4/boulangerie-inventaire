'use client';

// src/components/alertes/BandeauFournil.tsx
//
// R79 (propriétaire, 03/12/2026) — « Fournil à modifier ». Profil manager : tant
// qu'une commande prise après 13h (retrait aujourd'hui ou demain), ou après le ticket
// du fournil déjà imprimé (R86, 15/12/2026), n'est pas
// répercutée au fournil, un bandeau rouge reste AU PREMIER PLAN, sur tous les
// écrans. Il dit quoi changer, ouvre les prévisions du bon jour, et ne s'en va
// qu'avec « C'est corrigé ». La notification système prévient ; le bandeau, lui,
// empêche d'oublier.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

type Alerte = { id: number; journee: string; phrase: string; url: string; ticketDejaImprime?: boolean };

/** Le manager a la tablette en main : on relit souvent. */
const INTERVALLE_MS = 45_000;

export function BandeauFournil() {
  const [alertes, setAlertes] = useState<Alerte[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      const r = await fetch('/api/alertes-fournil', { cache: 'no-store' });
      if (!r.ok) return;
      const d = (await r.json()) as { alertes?: Alerte[] };
      if (Array.isArray(d.alertes)) setAlertes(d.alertes);
    } catch {
      /* réseau faible : on garde ce qui est affiché */
    }
  }, []);

  useEffect(() => {
    const premier = setTimeout(() => void charger(), 0);
    const tic = setInterval(() => {
      if (document.visibilityState === 'visible') void charger();
    }, INTERVALLE_MS);
    const auReveil = () => {
      if (document.visibilityState === 'visible') void charger();
    };
    document.addEventListener('visibilitychange', auReveil);
    return () => {
      clearTimeout(premier);
      clearInterval(tic);
      document.removeEventListener('visibilitychange', auReveil);
    };
  }, [charger]);

  const corrige = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const r = await fetch('/api/alertes-fournil', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: alertes.map((a) => a.id), par: 'Manager' }),
      });
      if (!r.ok) throw new Error();
      setAlertes([]);
    } catch {
      setErreur('Pas enregistré : vérifiez la connexion, puis touchez de nouveau « C’est corrigé ».');
    } finally {
      setOccupe(false);
    }
  };

  if (alertes.length === 0) return null;

  return (
    <div
      role="alert"
      className="sans-impression fixed inset-x-0 top-0 z-50 bg-bloquant-plein px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-bloquant-plein-texte shadow-lg"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold uppercase tracking-wide">Fournil à modifier</p>
          {alertes.map((a) => (
            <p key={a.id} className="chiffres text-base font-semibold leading-snug text-pretty">
              {a.phrase}
            </p>
          ))}
          {alertes.some((a) => a.ticketDejaImprime) ? (
            <p className="mt-0.5 text-sm font-medium text-pretty">
              Le ticket du fournil est déjà imprimé : corrigez les prévisions, puis réimprimez-le.
            </p>
          ) : null}
          {erreur ? <p className="mt-1 text-sm font-medium">{erreur}</p> : null}
        </div>
        <div className="flex shrink-0 gap-2">
          <Link
            href={alertes[0].url}
            className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-white px-4 text-sm font-semibold text-bloquant sm:flex-none"
          >
            Ouvrir les prévisions
          </Link>
          <button
            type="button"
            disabled={occupe}
            onClick={() => void corrige()}
            className="min-h-11 flex-1 rounded-xl border-2 border-white px-4 text-sm font-semibold disabled:opacity-60 sm:flex-none"
          >
            C’est corrigé
          </button>
        </div>
      </div>
    </div>
  );
}
