'use client';

// src/components/reglages/Fenetre.tsx
//
// Pièces communes des fenêtres de l'onglet « Produits » des réglages : la fenêtre
// par-dessus la page (même <dialog> que l'annulation d'une commande), le champ
// de prix au pavé de l'application, le choix « Non / Oui », le prénom du manager
// et l'affichage d'un refus à côté du champ fautif. Aucune règle ici.

import { useEffect, useRef, type ReactNode } from 'react';
import { BoutonCorrection, Signalement } from '@/components/signalement';
import { PaveEntier, PaveMontant } from '@/components/saisie';
import { texteDepuisCentimes } from '@/components/saisie/lecteurs';
import { formaterEuros, lireMontant } from '@/domaine/argent';
import type { Echec } from '@/domaine/resultat';
import { libelleSortie } from './formulaireAjout';

/** Ce que la liste fait d'un refus « existe déjà » : libellé vrai du bouton, et l'action. */
export type Doublon = {
  libelle: (refus: Echec) => string | undefined;
  /** Rend un refus à montrer dans la fenêtre, ou null (fenêtre fermée / nom ramené sous les doigts). */
  agir: (refus: Echec) => Promise<Echec | null>;
};

export const CHAMP_FENETRE =
  'min-h-12 w-full rounded-2xl border-2 border-transparent bg-segment-fond px-3 text-lg text-ink placeholder:text-ink-3';

/** Bouton à cocher (rayon, taille, Non / Oui) : mêmes teintes que les onglets de la page. */
export function classeChoix(actif: boolean): string {
  return `min-h-12 rounded-2xl border-2 px-4 text-base ${
    actif ? 'border-transparent bg-accent-doux font-semibold text-accent' : 'border-transparent bg-segment-fond text-ink-2'
  }`;
}

/** Fenêtre par-dessus la page : le fond ne se touche pas, Échap ferme (sauf pendant l'envoi). */
export function Fenetre({
  id,
  titre,
  onFermer,
  occupe = false,
  children,
}: {
  id: string;
  titre: string;
  onFermer: () => void;
  occupe?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-titre`}
      onClose={onFermer}
      onCancel={(e) => {
        if (occupe) e.preventDefault();
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-lg border-0 bg-transparent p-0 text-ink backdrop:bg-voile"
    >
      <div className="max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl bg-surface p-5 shadow-xl">
        <h2 id={`${id}-titre`} className="text-lg font-bold text-ink">
          {titre}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

/** Prix tapé (chaîne) → centimes pour le pavé ; null si vide ou illisible. */
function centimesDe(texte: string): number | null {
  const r = lireMontant(texte);
  return r.ok ? r.donnees : null;
}

/**
 * Un prix : le montant lu s'affiche en gros ; toucher ouvre le pavé décimal de
 * l'application. Le prix reste une chaîne (« 1,60 »), lue par le serveur.
 */
export function ChampPrix({
  id,
  libelle,
  sousTitre,
  suffixe,
  valeur,
  onChange,
  ouvert,
  onOuvrir,
  enErreur = false,
}: {
  id: string;
  libelle: string;
  sousTitre?: string;
  /** Unité du prix sous le libellé (« € le kilo ») ; reprise en sous-titre du pavé. Facultatif. */
  suffixe?: string;
  valeur: string;
  onChange: (texte: string) => void;
  ouvert: boolean;
  onOuvrir: (ouvert: boolean) => void;
  enErreur?: boolean;
}) {
  const lu = centimesDe(valeur);
  return (
    <div>
      <button
        id={id}
        type="button"
        aria-expanded={ouvert}
        onClick={() => onOuvrir(!ouvert)}
        className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 text-left ${
          enErreur ? 'border-bloquant bg-surface' : ouvert ? 'border-accent bg-surface' : 'border-transparent bg-segment-fond'
        }`}
      >
        {suffixe ? (
          <span className="grid">
            <span className="text-sm text-ink-2">{libelle}</span>
            <span className="text-sm font-semibold text-ink">{suffixe}</span>
          </span>
        ) : (
          <span className="text-sm text-ink-2">{libelle}</span>
        )}
        <span className="chiffres text-xl font-semibold text-ink">
          {valeur.trim() === '' ? <span className="text-base font-normal text-ink-3">Toucher pour saisir</span> : lu !== null ? formaterEuros(lu) : valeur}
        </span>
      </button>
      {ouvert ? (
        <div className="mt-2 grid max-w-72 gap-1">
          <PaveMontant
            libelle={libelle}
            sousTitre={sousTitre ?? suffixe}
            centimes={lu}
            onChange={(c) => onChange(c === null ? '' : texteDepuisCentimes(c))}
            libelleValider="Valider"
            onValider={() => onOuvrir(false)}
          />
          <button type="button" onClick={() => onOuvrir(false)} className="min-h-12 text-sm text-ink-2 underline underline-offset-2">
            Fermer le pavé
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** « Non / Oui » : deux gros boutons. */
export function ChoixOuiNon({ libelle, valeur, onChange }: { libelle: string; valeur: boolean; onChange: (oui: boolean) => void }) {
  return (
    <div role="group" aria-label={libelle}>
      <p className="mb-1 text-sm text-ink-2">{libelle}</p>
      <div className="flex gap-1.5">
        <button type="button" aria-pressed={!valeur} onClick={() => onChange(false)} className={`${classeChoix(!valeur)} min-w-24`}>
          Non
        </button>
        <button type="button" aria-pressed={valeur} onClick={() => onChange(true)} className={`${classeChoix(valeur)} min-w-24`}>
          Oui
        </button>
      </div>
    </div>
  );
}

/**
 * Le prénom du manager qui enregistre : demandé à CHAQUE enregistrement, jamais
 * présélectionné ni retenu (la tablette est partagée) — sauf sur l'appareil manager
 * reconnu, où l'écran appelant le présélectionne (modifiable). Même champ que « Qui autorise ? ».
 */
export function ChampPar({ valeur, onChange, enErreur = false }: { valeur: string; onChange: (v: string) => void; enErreur?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-ink-2">Qui enregistre&nbsp;?</span>
      <input
        id="champ-par"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Prénom du manager"
        autoComplete="off"
        maxLength={40}
        className={`${CHAMP_FENETRE} ${enErreur ? 'border-bloquant' : ''}`}
      />
    </label>
  );
}

/** Remet le curseur dans le prénom (après un refus « prénom vide »), champ ramené sous les yeux. */
export function focaliserPrenom(): void {
  const champ = document.getElementById('champ-par');
  champ?.focus();
  champ?.scrollIntoView({ block: 'center' });
}

/**
 * Refus affiché À CÔTÉ du champ qu'il nomme (`champ`), avec sa sortie : le
 * bouton qui applique `valeurProposee`, ou « corriger » qui ramène sur le champ.
 * `champs` : champs de cet emplacement ; `autres` : tout refus dont le champ
 * n'est dans aucun emplacement (réseau, accès…), montré en bas de la fenêtre.
 */
export function RefusAffiche({
  refus,
  champs,
  autres = false,
  onCorriger,
  onAutre,
  libelleSurcharge,
  className = 'mt-2',
}: {
  refus: Echec | null;
  champs: readonly string[];
  autres?: boolean;
  /** Libellé du bouton quand celui du catalogue ne dirait pas vrai ici (ex. « Changer le nom »). */
  libelleSurcharge?: (refus: Echec) => string | undefined;
  onCorriger: (refus: Echec, valeurProposee: unknown) => void;
  onAutre: (refus: Echec) => void;
  className?: string;
}) {
  if (!refus) return null;
  const ici = refus.champ !== undefined && champs.includes(refus.champ);
  if (autres ? ici : !ici) return null;
  const libelle = libelleSurcharge?.(refus) ?? libelleSortie(refus);
  const avecValeur = refus.valeurProposee !== undefined;
  return (
    <Signalement
      className={className}
      signalement={refus}
      libelleCorrection={avecValeur ? libelle : undefined}
      onCorriger={avecValeur ? (v) => onCorriger(refus, v) : undefined}
      autreSortie={avecValeur && libelle ? undefined : <BoutonCorrection libelle={libelle ?? 'Corriger'} onClick={() => onAutre(refus)} />}
    />
  );
}

/** Minimum de parts, facultatif : le montant s'affiche, toucher ouvre le pavé entier. */
export function ChampMinimum({
  valeur,
  onChange,
  ouvert,
  onOuvrir,
  enErreur = false,
}: {
  valeur: string;
  onChange: (texte: string) => void;
  ouvert: boolean;
  onOuvrir: (ouvert: boolean) => void;
  enErreur?: boolean;
}) {
  const lu = valeur.trim() === '' ? null : Number(valeur);
  return (
    <div>
      <button
        id="champ-minimum"
        type="button"
        aria-expanded={ouvert}
        onClick={() => onOuvrir(!ouvert)}
        className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 text-left ${
          enErreur ? 'border-bloquant bg-surface' : ouvert ? 'border-accent bg-surface' : 'border-transparent bg-segment-fond'
        }`}
      >
        <span className="text-sm text-ink-2">Minimum de parts (facultatif)</span>
        <span className="chiffres text-xl font-semibold text-ink">{valeur.trim() === '' ? 'Aucun' : `${valeur.trim()} parts`}</span>
      </button>
      {ouvert ? (
        <div className="mt-2 grid max-w-72 gap-1">
          <PaveEntier
            libelle="Minimum de parts"
            contexte="commande"
            libelleUnite="parts"
            chiffresMax={3}
            quantite={lu}
            onChange={(n) => onChange(n === null ? '' : String(n))}
            libelleValider="Valider"
            onValider={() => onOuvrir(false)}
          />
          <button
            type="button"
            onClick={() => {
              onChange('');
              onOuvrir(false);
            }}
            className="min-h-12 text-sm text-ink-2 underline underline-offset-2"
          >
            Aucun minimum
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Un refus sans valeur à appliquer dont le champ n'est pas dans cette fenêtre ne peut
 * pas être « corrigé » ici : son bouton dit « Fermer » (jamais un bouton qui cherche un champ absent).
 * `cibles` : champs réellement présents et atteignables dans la fenêtre.
 */
export function sortieSansCible(e: Echec, cibles: readonly string[]): string | undefined {
  if (e.valeurProposee !== undefined || e.code === 'ERR_SERVEUR_INDISPONIBLE') return undefined;
  return e.champ !== undefined && cibles.includes(e.champ) ? undefined : 'Fermer';
}

/** Pourquoi un bouton est inactif : dit à côté du bouton, jamais un bouton muet. */
export function PourquoiInactif({ texte }: { texte: string | null }) {
  return texte ? <p className="w-full text-right text-sm text-ink-2">{texte}</p> : null;
}
