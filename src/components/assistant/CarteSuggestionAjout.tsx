'use client';

// src/components/assistant/CarteSuggestionAjout.tsx
//
// Carte « Ce produit n'est pas dans la liste » sous une fiche Brouillon (assistant du manager,
// étape 4, 18/12/2026, §5.3). La suggestion est calculée par l'APPLICATION (`suggestionsAjout`), jamais
// par l'IA ; le brouillon n'est pas touché. « L'ajouter aux produits » ouvre Réglages → Produits
// prérempli (même mémoire de session que les fiches de réglage) ; rien n'est créé ici : nom, rayon,
// prix et prénom se remplissent ou se confirment dans la fenêtre. « Non merci » ferme la carte
// (mémoire de session).
//
// Le libellé de la ligne est un texte tapé par un vendeur ou lu par l'IA : il est montré comme une
// DONNÉE (entre guillemets, borné à 60 caractères), jamais comme une phrase de l'application.
// Cibles 48 px au moins, 56 px pour le bouton principal ; texte 16 px au moins.
// Propriétaire : `design-ux`.

import { useState } from 'react';
import { Alerte, Bouton, Carte, LienBouton } from '@/components/ui';
import { formaterEuros } from '@/domaine/argent';
import { LONGUEUR_MAX_NOM } from '@/domaine/ajoutProduit';
import type { SuggestionAjout } from '@/domaine/assistantReglages';
import type { Echec } from '@/domaine/resultat';
import { libelleMontre } from './suggestionAjout';

export function CarteSuggestionAjout({
  suggestion,
  typeConfirme,
  occupe,
  onConfirmerType,
  onAjouter,
  onNonMerci,
}: {
  suggestion: SuggestionAjout;
  typeConfirme: boolean;
  occupe: boolean;
  onConfirmerType: () => void;
  /** Écrit le préremplissage puis ouvre Réglages ; rend le refus à montrer s'il ne peut pas l'être. */
  onAjouter: () => Echec | null;
  onNonMerci: () => void;
}) {
  const [refus, setRefus] = useState<Echec | null>(null);
  const { libelle, gateau, prixDicteCentimes, nomProche } = suggestion;

  return (
    <Carte className="border-dashed p-4 sm:p-5">
      <p className="text-base font-semibold text-ink-2">Suggestion</p>
      <h2 className="mt-0.5 text-lg font-semibold text-ink">Ce produit n’est pas dans la liste.</h2>
      <p className="mt-2 text-base text-ink">
        <span className="text-ink-2">Ligne libre : </span>« {libelleMontre(libelle, LONGUEUR_MAX_NOM)} »
      </p>
      {nomProche !== null ? (
        <p className="mt-1 text-base text-ink">
          <span className="text-ink-2">Il existe déjà : </span>« {nomProche} »
        </p>
      ) : null}

      {gateau !== null ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl bg-attention-doux px-3 py-2">
          <p className="min-w-0 text-base text-ink">
            <span className="text-ink-2">Type : </span>
            {gateau ? 'gâteau' : 'produit à la pièce'} <span className="text-ink-2">— proposé, à confirmer</span>
          </p>
          <button
            type="button"
            aria-pressed={typeConfirme}
            onClick={onConfirmerType}
            className={`min-h-12 w-full rounded-xl px-3 text-base font-semibold sm:w-auto ${typeConfirme ? 'bg-ok-doux text-ok' : 'bg-surface text-accent'}`}
          >
            {typeConfirme ? 'Confirmé' : 'Confirmer'}
          </button>
        </div>
      ) : null}
      {prixDicteCentimes !== null && gateau !== true ? (
        <p className="mt-3 rounded-xl bg-attention-doux px-3 py-2 text-base text-ink">
          <span className="text-ink-2">Prix dit : </span>
          {formaterEuros(prixDicteCentimes)} <span className="text-ink-2">— à confirmer dans la fenêtre</span>
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Bouton variante="principal" onClick={() => setRefus(onAjouter())} disabled={occupe} className="min-h-14 w-full sm:w-auto">
          L’ajouter aux produits
        </Bouton>
        <Bouton variante="discret" onClick={onNonMerci} disabled={occupe} className="min-h-12 w-full sm:ml-auto sm:w-auto">
          Non merci
        </Bouton>
      </div>
      {refus ? (
        <div className="mt-3 space-y-2">
          <Alerte>{refus.message}</Alerte>
          <LienBouton href="/commandes/reglages" variante="principal" className="min-h-12 w-full sm:w-auto">
            Ouvrir les réglages
          </LienBouton>
        </div>
      ) : null}
    </Carte>
  );
}
