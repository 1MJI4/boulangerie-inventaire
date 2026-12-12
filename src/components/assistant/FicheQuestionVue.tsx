'use client';

// src/components/assistant/FicheQuestionVue.tsx
//
// Fiche Question de l'assistant du manager (12/12/2026) : la question (écrite
// par nous, `texteQuestion`), un bouton par choix — le toucher envoie aussitôt
// sa `consigne` — puis un champ libre « Autre réponse ». Propriétaire : `design-ux`.

import { Bouton, Carte } from '@/components/ui';
import type { ChoixQuestion } from '@/assistant/harnais';
import { ChampPhrase } from './ChampPhrase';

export function FicheQuestionVue({
  question,
  choix,
  occupe,
  onRepondre,
}: {
  question: string;
  choix: readonly ChoixQuestion[];
  occupe: boolean;
  onRepondre: (consigne: string) => void;
}) {
  return (
    <Carte className="p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-ink text-pretty">{question}</h2>
      {choix.length > 0 ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {choix.map((c, i) => (
            <Bouton
              key={`${i}-${c.libelle}`}
              variante="secondaire"
              disabled={occupe}
              onClick={() => onRepondre(c.consigne)}
              className="w-full text-left sm:w-auto"
            >
              {c.libelle}
            </Bouton>
          ))}
        </div>
      ) : null}
      <ChampPhrase libelle="Autre réponse" bouton="Envoyer la réponse" occupe={occupe} onEnvoyer={onRepondre} />
    </Carte>
  );
}
