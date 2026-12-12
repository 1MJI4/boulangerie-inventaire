'use client';

// src/components/assistant/FicheHorsPorteeVue.tsx
//
// Fiche « Je ne sais pas faire » de l'assistant du manager (12/12/2026) : une
// INFORMATION (`INFO_ASSISTANT_HORS_PORTEE`, textes d'une table fermée du domaine)
// et, s'il existe, le lien vers l'écran où le faire à la main. Propriétaire : `design-ux`.

import { Alerte, LienBouton } from '@/components/ui';
import type { Information } from '@/domaine/resultat';

export function FicheHorsPorteeVue({
  information,
  chemin,
}: {
  information: Information;
  chemin: { libelle: string; href: string } | null;
}) {
  return (
    <div className="space-y-2">
      <Alerte ton="info">{information.message}</Alerte>
      {chemin ? (
        <LienBouton href={chemin.href} className="w-full sm:w-auto">
          {chemin.libelle}
        </LienBouton>
      ) : null}
    </div>
  );
}
