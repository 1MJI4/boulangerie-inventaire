'use client';

// src/components/reglages/FenetreMessage.tsx
//
// Message posé PAR-DESSUS la page (même fenêtre que les autres de Réglages) quand un
// toucher venu de l'assistant ne peut pas ouvrir sa fenêtre : taille introuvable ou déjà
// dans l'état demandé, produit déjà retiré… Un toucher ne reste jamais muet. Un seul
// bouton : la sortie. Aucune règle ici : le texte vient de `formulaireAjout.ts`.

import { Bouton } from '@/components/ui';
import { typographier } from '@/domaine/messages';
import { Fenetre } from './Fenetre';

export function FenetreMessage({
  titre,
  message,
  bouton,
  onFermer,
}: {
  titre: string;
  message: string;
  bouton: string;
  onFermer: () => void;
}) {
  return (
    <Fenetre id="message-assistant" titre={typographier(titre)} onFermer={onFermer}>
      <p className="mt-3 text-base text-ink">{typographier(message)}</p>
      <div className="mt-4 flex justify-end">
        <Bouton variante="principal" autoFocus className="min-h-14 w-full sm:w-auto" onClick={onFermer}>
          {bouton}
        </Bouton>
      </div>
    </Fenetre>
  );
}
