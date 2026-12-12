'use client';

// src/components/assistant/FicheBrouillonVue.tsx
//
// Fiche « Brouillon — à confirmer » de l'assistant du manager (12/12/2026). Tout
// ce qui est écrit vient des DONNÉES validées par le domaine (`FicheBrouillon`),
// jamais du texte de l'IA : libellés du catalogue à la lettre (LOI 5), prix du
// tarif, refus habituels (mêmes messages que le formulaire). Un refus n'empêche
// pas « Ouvrir le brouillon » : la sortie en un geste est dans le formulaire.
// Champs « proposés » (unité, gâteau ou non, qui le fait) et prix dicté : ils
// n'entrent dans le formulaire que si le manager touche « Confirmer ».
// Propriétaire : `design-ux`.

import { useState } from 'react';
import { Alerte, Bouton, Carte, LienBouton, Puce } from '@/components/ui';
import { formaterEuros } from '@/domaine/argent';
import { formaterHeure, lireHeure } from '@/domaine/reglement';
import { motDuChoix } from '@/domaine/gouts';
import type { FicheBrouillon, LigneFiche, OrigineChamp } from '@/domaine/assistant';
import type { Echec } from '@/domaine/resultat';
import { GOUTS_SUR_COMMANDE } from '@/catalogue/goutsSurCommande';
import { CHOIX_POSTE_LIBRE } from '@/catalogue/postesProduction';
import { cleConfirmation } from './preremplissage';
import { ChampPhrase } from './ChampPhrase';

function heureEnClair(heure: string): string {
  const minutes = lireHeure(heure);
  return minutes === null ? heure : formaterHeure(minutes);
}

/** « Nom · retrait samedi 19 décembre à 10h00 (vous avez écrit : samedi) ». */
function enTete(f: FicheBrouillon): string {
  const nom = f.client ?? 'Nom à compléter';
  const quand = [f.dateEnToutesLettres, f.heureRetrait ? `à ${heureEnClair(f.heureRetrait)}` : null].filter(Boolean).join(' ');
  const retrait = quand ? `retrait ${quand}` : 'retrait à compléter';
  const dite = f.dateDite ? ` (vous avez écrit : ${f.dateDite})` : '';
  return `${nom} · ${retrait}${dite}`;
}

/** Le mot du choix de la ligne : « Viande » (burger), « Sorte » (beignet), sinon « Goût ». */
function motDesGouts(l: LigneFiche): string {
  const choix = l.produitId ? GOUTS_SUR_COMMANDE[l.produitId] : undefined;
  if (choix?.liste === 'propre') return motDuChoix(choix) === 'sorte' ? 'Sorte' : 'Viande';
  return l.gouts.length > 1 ? 'Goûts' : 'Goût';
}

function postesEnClair(postes: readonly string[]): string {
  return CHOIX_POSTE_LIBRE.filter((c) => postes.includes(c.valeur))
    .map((c) => c.libelle)
    .join(', ');
}

function Detail({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <p className="text-[15px] text-ink">
      <span className="text-ink-2">{libelle} : </span>
      {children}
    </p>
  );
}

/** Un champ « proposé » (ou le prix dicté, toujours à confirmer) et son bouton « Confirmer ». */
function ChampAConfirmer({
  libelle,
  valeur,
  origine,
  aConfirmer,
  confirme,
  onConfirmer,
}: {
  libelle: string;
  valeur: string;
  origine: OrigineChamp;
  /** Le prix dicté reste « à confirmer » même dit par le manager. */
  aConfirmer?: boolean;
  confirme: boolean;
  onConfirmer: () => void;
}) {
  if (origine === 'dit' && !aConfirmer) return <Detail libelle={libelle}>{valeur}</Detail>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl bg-attention-doux px-3 py-2">
      <p className="min-w-0 text-[15px] text-ink">
        <span className="text-ink-2">{libelle} : </span>
        {valeur} <span className="text-sm text-ink-2">— {aConfirmer ? 'à confirmer' : 'proposé'}</span>
      </p>
      <button
        type="button"
        aria-pressed={confirme}
        onClick={onConfirmer}
        className={`min-h-11 w-full rounded-xl px-3 text-[15px] font-semibold sm:w-auto ${
          confirme ? 'bg-ok-doux text-ok' : 'bg-surface text-accent'
        }`}
      >
        {confirme ? 'Confirmé' : 'Confirmer'}
      </button>
    </div>
  );
}

function LigneVue({
  ligne: l,
  index,
  confirmes,
  onConfirmer,
}: {
  ligne: LigneFiche;
  index: number;
  confirmes: readonly string[];
  onConfirmer: (cle: string) => void;
}) {
  const confirmation = (champ: 'gateau' | 'unite' | 'postes' | 'prix') => {
    const cle = cleConfirmation(index, champ);
    return { confirme: confirmes.includes(cle), onConfirmer: () => onConfirmer(cle) };
  };
  return (
    <li className="space-y-1.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-base font-semibold text-ink">
          {l.libelle}
          {l.type === 'libre' ? (
            <Puce ton="accent" className="ml-2 align-middle">
              Autre demande
            </Puce>
          ) : null}
        </p>
        <p className="chiffres text-base text-ink">{l.quantiteAffichee ?? <span className="text-ink-2">quantité à compléter</span>}</p>
      </div>
      {l.demande ? <p className="text-xs text-ink-2">demandé : « {l.demande} »</p> : null}
      {l.prixUnitaireCentimes !== null ? <Detail libelle="Prix du tarif">{formaterEuros(l.prixUnitaireCentimes)}</Detail> : null}
      {l.gouts.length > 0 ? <Detail libelle={motDesGouts(l)}>{l.gouts.join(' · ')}</Detail> : null}
      {l.formes ? <Detail libelle="Chiffres ou lettres">{l.formes}</Detail> : null}
      {l.ecriture ? <Detail libelle="Écriture">« {l.ecriture} »</Detail> : null}
      {l.note ? <Detail libelle="Note">{l.note}</Detail> : null}
      {l.decorations.length > 0 ? <Detail libelle="Décorations">{l.decorations.join(' · ')}</Detail> : null}
      {l.gateau ? (
        <ChampAConfirmer libelle="Gâteau" valeur={l.gateau.valeur ? 'oui' : 'non'} origine={l.gateau.origine} {...confirmation('gateau')} />
      ) : null}
      {l.unite ? <ChampAConfirmer libelle="Unité" valeur={l.unite.valeur} origine={l.unite.origine} {...confirmation('unite')} /> : null}
      {l.postes ? (
        <ChampAConfirmer libelle="Fait par" valeur={postesEnClair(l.postes.valeur)} origine={l.postes.origine} {...confirmation('postes')} />
      ) : null}
      {l.prixDicteCentimes !== null ? (
        <ChampAConfirmer
          libelle="Prix dicté"
          valeur={formaterEuros(l.prixDicteCentimes)}
          origine="dit"
          aConfirmer
          {...confirmation('prix')}
        />
      ) : null}
      {l.blocages.map((e, i) => (
        <Alerte key={`${e.code}-${i}`}>{e.message}</Alerte>
      ))}
    </li>
  );
}

export function FicheBrouillonVue({
  fiche,
  confirmes,
  occupe,
  onConfirmer,
  onOuvrir,
  onCorriger,
  onEcarter,
}: {
  fiche: FicheBrouillon;
  confirmes: readonly string[];
  occupe: boolean;
  onConfirmer: (cle: string) => void;
  /** Ouvre le formulaire prérempli ; rend le refus à montrer s'il ne peut pas l'être. */
  onOuvrir: () => Echec | null;
  onCorriger: (phrase: string) => void;
  onEcarter: () => void;
}) {
  const [correction, setCorrection] = useState(false);
  const [refusOuverture, setRefusOuverture] = useState<Echec | null>(null);
  return (
    <Carte className="p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-ink">Brouillon — à confirmer</h2>
      <p className="mt-1 text-[15px] text-ink">{enTete(fiche)}</p>
      {fiche.telephone ? <p className="text-sm text-ink-2">{fiche.telephone}</p> : null}
      {fiche.remarques ? <p className="mt-1 text-sm text-ink-2">Remarque : {fiche.remarques}</p> : null}

      {fiche.blocages.length > 0 ? (
        <div className="mt-3 space-y-2">
          {fiche.blocages.map((e, i) => (
            <Alerte key={`${e.code}-${i}`}>{e.message}</Alerte>
          ))}
        </div>
      ) : null}

      {fiche.lignes.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {fiche.lignes.map((l, i) => (
            <LigneVue key={i} ligne={l} index={i} confirmes={confirmes} onConfirmer={onConfirmer} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[15px] text-ink-2">Aucun produit pour l’instant.</p>
      )}

      {fiche.aCompleter.length > 0 ? (
        <p className="mt-3 rounded-xl bg-segment-fond px-3 py-2 text-[15px] text-ink">
          <span className="font-semibold">À compléter : </span>
          {fiche.aCompleter.join(', ')}.
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Bouton variante="principal" onClick={() => setRefusOuverture(onOuvrir())} disabled={occupe} className="w-full sm:w-auto">
          Ouvrir le brouillon
        </Bouton>
        <Bouton
          variante="secondaire"
          aria-expanded={correction}
          onClick={() => setCorrection((c) => !c)}
          disabled={occupe}
          className="w-full sm:w-auto"
        >
          Corriger par une phrase
        </Bouton>
        <Bouton variante="discret" onClick={onEcarter} disabled={occupe} className="w-full sm:ml-auto sm:w-auto">
          Écarter
        </Bouton>
      </div>
      {refusOuverture ? (
        <div className="mt-3 space-y-2">
          <Alerte>{refusOuverture.message}</Alerte>
          <LienBouton href="/brouillons/nouveau" variante="principal" className="w-full sm:w-auto">
            Ouvrir le formulaire
          </LienBouton>
        </div>
      ) : null}
      {correction ? (
        <ChampPhrase libelle="Ce qu’il faut changer" bouton="Envoyer la correction" occupe={occupe} focusAuDebut onEnvoyer={onCorriger} />
      ) : null}
    </Carte>
  );
}
