'use client';

// src/components/assistant/ChampPhrase.tsx
//
// Une phrase envoyée à l'assistant, sous une fiche : « Corriger par une phrase »
// (fiche Brouillon) ou « Autre réponse » (fiche Question). Une ligne + un bouton ;
// en 375 px le bouton passe sur toute la largeur. Bouton touché champ vide : le
// curseur va dans le champ (jamais un toucher sans effet). Propriétaire : `design-ux`.

import { useEffect, useId, useRef, useState } from 'react';
import { Bouton } from '@/components/ui';

export function ChampPhrase({
  libelle,
  bouton,
  occupe,
  focusAuDebut = false,
  onEnvoyer,
}: {
  libelle: string;
  bouton: string;
  occupe: boolean;
  /** Le champ vient d'être ouvert par un toucher : le curseur y est posé. */
  focusAuDebut?: boolean;
  onEnvoyer: (phrase: string) => void;
}) {
  const id = useId();
  const champ = useRef<HTMLInputElement>(null);
  const [phrase, setPhrase] = useState('');

  useEffect(() => {
    if (focusAuDebut) champ.current?.focus();
  }, [focusAuDebut]);

  const envoyer = () => {
    if (occupe) return;
    if (phrase.trim() === '') {
      champ.current?.focus();
      return;
    }
    onEnvoyer(phrase.trim());
  };

  return (
    <form
      className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer();
      }}
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
          {libelle}
        </label>
        <input
          ref={champ}
          id={id}
          type="text"
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          enterKeyHint="send"
          className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
        />
      </div>
      <Bouton type="submit" variante="principal" disabled={occupe} className="w-full sm:w-auto">
        {bouton}
      </Bouton>
    </form>
  );
}
