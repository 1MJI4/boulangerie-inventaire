'use client';

// src/components/assistant/FicheReglageVue.tsx
//
// Fiche de RÉGLAGE de l'assistant du manager (étape 4, 18/12/2026) : nouveau produit,
// changement de prix, action sur un produit ajouté, taille de gâteau ouverte ou fermée.
// Sur cet écran, le manager doit pouvoir voir CE QUI VA CHANGER et toucher UN bouton qui
// ouvre la fenêtre de Réglages déjà remplie : rien n'est enregistré ici.
//
// Tout ce qui est écrit vient du domaine (`FicheReglage`, texte écrit par l'application).
// Seuls un nom dicté (nouveau produit) et un nouveau nom viennent du manager par l'IA :
// ils sont montrés comme des DONNÉES (entre guillemets, « à confirmer »), jamais comme une
// phrase de l'application. Aucun prix ne se saisit ici : un prix dicté est « à confirmer »
// et se valide dans la fenêtre de Réglages, signée du prénom.
//
// Tout refus montré porte sa sortie, aussi visible que le message : « Écarter la fiche »
// (déjà dans cet état), « Corriger par une phrase » (introuvable), ou la fenêtre elle-même
// (un champ rempli qu'elle fait corriger, avec sa propre sortie).
// Cibles 48 px au moins, 56 px pour le bouton de la fiche ; texte 16 px au moins.
// Propriétaire : `design-ux`.

import { useState } from 'react';
import { Alerte, Bouton, Carte, LienBouton } from '@/components/ui';
import type { FicheReglage } from '@/domaine/assistantReglages';
import type { Echec } from '@/domaine/resultat';
import { ChampPhrase } from './ChampPhrase';
import {
  CONFIRMATION_RAYON,
  CONFIRMATION_TYPE,
  refusBloqueLOuverture,
  rubriqueReglage,
  sortieRefusReglage,
  texteBoutonReglage,
} from './preremplissageReglage';

function Detail({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <p className="text-base text-ink">
      <span className="text-ink-2">{libelle} : </span>
      {children}
    </p>
  );
}

/** Une valeur « à confirmer » (prix dicté, nom proposé…) ou « proposée » avec son bouton « Confirmer ». */
function ChampAConfirmer({
  libelle,
  valeur,
  propose,
  confirme,
  onConfirmer,
}: {
  libelle: string;
  valeur: string;
  /** Champ proposé (type, rayon) : il n'entre dans la fenêtre que confirmé. Sinon : à confirmer dans la fenêtre. */
  propose: boolean;
  confirme: boolean;
  onConfirmer: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl bg-attention-doux px-3 py-2">
      <p className="min-w-0 text-base text-ink">
        <span className="text-ink-2">{libelle} : </span>
        {valeur} <span className="text-base text-ink-2">— {propose ? 'proposé, à confirmer' : 'à confirmer'}</span>
      </p>
      {propose ? (
        <button
          type="button"
          aria-pressed={confirme}
          onClick={onConfirmer}
          className={`min-h-12 w-full rounded-xl px-3 text-base font-semibold sm:w-auto ${confirme ? 'bg-ok-doux text-ok' : 'bg-surface text-accent'}`}
        >
          {confirme ? 'Confirmé' : 'Confirmer'}
        </button>
      ) : null}
    </div>
  );
}

export function FicheReglageVue({
  fiche,
  confirmes,
  occupe,
  onConfirmer,
  onOuvrir,
  onCorriger,
  onEcarter,
}: {
  fiche: FicheReglage;
  confirmes: readonly string[];
  occupe: boolean;
  onConfirmer: (cle: string) => void;
  /** Écrit la fiche en mémoire de session puis ouvre Réglages ; rend le refus à montrer s'il ne peut pas l'être. */
  onOuvrir: () => Echec | null;
  onCorriger: (phrase: string) => void;
  onEcarter: () => void;
}) {
  const [correction, setCorrection] = useState(false);
  const [refusOuverture, setRefusOuverture] = useState<Echec | null>(null);
  const p = fiche.proposition;
  const bloque = refusBloqueLOuverture(fiche.refus);
  const sorties = fiche.refus.map(sortieRefusReglage);
  const ecarterEnPremier = sorties.includes('ecarter');
  const parFenetre = sorties.includes('fenetre');

  return (
    <Carte className="p-4 sm:p-5">
      <p className="text-base font-semibold text-ink-2">{rubriqueReglage(p)}</p>
      <h2 className="mt-0.5 text-lg font-semibold text-ink">{fiche.titre}</h2>

      {fiche.lignes.length > 0 ? (
        <div className="mt-3 space-y-1.5">
          {fiche.lignes.map((l, i) => {
            const cle = p.genre === 'produit' && l.libelle === 'Type' ? CONFIRMATION_TYPE : p.genre === 'produit' && l.libelle === 'Rayon' ? CONFIRMATION_RAYON : null;
            const propose = cle !== null && l.aConfirmer;
            // Le nom dicté d'un nouveau produit est une donnée : entre guillemets et à confirmer.
            const nomDicte = p.genre === 'produit' && l.libelle === 'Nom';
            if (l.libelle === 'Effet') {
              return (
                <p key={i} className="text-base text-ink-2">
                  {l.valeur}
                </p>
              );
            }
            if (l.aConfirmer || nomDicte) {
              return (
                <ChampAConfirmer
                  key={i}
                  libelle={l.libelle}
                  valeur={nomDicte ? `« ${l.valeur} »` : l.valeur}
                  propose={propose}
                  confirme={cle !== null && confirmes.includes(cle)}
                  onConfirmer={() => cle !== null && onConfirmer(cle)}
                />
              );
            }
            return (
              <Detail key={i} libelle={l.libelle}>
                {l.valeur}
              </Detail>
            );
          })}
        </div>
      ) : null}

      {fiche.refus.length > 0 ? (
        <div className="mt-3 space-y-2">
          {fiche.refus.map((e, i) => (
            <Alerte key={`${e.code}-${i}`}>{e.message}</Alerte>
          ))}
          {parFenetre && !bloque ? <p className="text-base text-ink-2">Vous le corrigez dans la fenêtre qui s’ouvre.</p> : null}
        </div>
      ) : null}

      {fiche.aCompleter.length > 0 ? (
        <p className="mt-3 rounded-xl bg-segment-fond px-3 py-2 text-base text-ink">
          <span className="font-semibold">À compléter : </span>
          {fiche.aCompleter.join(', ')}.
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {!bloque ? (
          <Bouton variante="principal" onClick={() => setRefusOuverture(onOuvrir())} disabled={occupe} className="min-h-14 w-full sm:w-auto">
            {texteBoutonReglage(p)}
          </Bouton>
        ) : ecarterEnPremier ? (
          <Bouton variante="principal" onClick={onEcarter} disabled={occupe} className="min-h-14 w-full sm:w-auto">
            Écarter la fiche
          </Bouton>
        ) : (
          <Bouton variante="principal" aria-expanded={correction} onClick={() => setCorrection((c) => !c)} disabled={occupe} className="min-h-14 w-full sm:w-auto">
            Corriger par une phrase
          </Bouton>
        )}
        {!(bloque && !ecarterEnPremier) ? (
          <Bouton variante="secondaire" aria-expanded={correction} onClick={() => setCorrection((c) => !c)} disabled={occupe} className="min-h-12 w-full sm:w-auto">
            Corriger par une phrase
          </Bouton>
        ) : null}
        {!(bloque && ecarterEnPremier) ? (
          <Bouton variante="discret" onClick={onEcarter} disabled={occupe} className="min-h-12 w-full sm:ml-auto sm:w-auto">
            Écarter
          </Bouton>
        ) : null}
      </div>
      {refusOuverture ? (
        <div className="mt-3 space-y-2">
          <Alerte>{refusOuverture.message}</Alerte>
          <LienBouton href="/commandes/reglages" variante="principal" className="min-h-12 w-full sm:w-auto">
            Ouvrir les réglages
          </LienBouton>
        </div>
      ) : null}
      {correction ? <ChampPhrase libelle="Ce qu’il faut changer" bouton="Envoyer la correction" occupe={occupe} focusAuDebut onEnvoyer={onCorriger} /> : null}
    </Carte>
  );
}
