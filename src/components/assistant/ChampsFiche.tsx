'use client';

// src/components/assistant/ChampsFiche.tsx
//
// Les champs qu'on remplit ou qu'on change directement sur la fiche « Brouillon »
// de l'assistant (12/12/2026) : un bouton par champ (« + Nom du client » s'il
// manque, sa valeur sinon) et la fenêtre qui s'ouvre au premier plan, avec LE
// MÊME contrôle que le formulaire de commande : champ du nom, pavé du téléphone
// (`PaveTelephone`), bande jour + heure avec jours fermés grisés
// (`BandeRetrait`), pavé des quantités (`PaveEntier`, `PaveDecimalPoids`).
// Aucune règle ici : le jour fermé et les heures d'ouverture viennent du domaine
// (données du calendrier), et toute valeur validée repart au serveur qui la
// rejuge (`FicheBrouillonVue` → `EcranAssistant`).
// Propriétaire : `design-ux`.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alerte, Bouton } from '@/components/ui';
import { BandeRetrait } from '@/components/commande/BandeRetrait';
import type { ContexteCalendrier } from '@/components/commande/modele';
import { PaveDecimalPoids, PaveEntier, PaveTelephone } from '@/components/saisie';
import { fermetureDuJour } from '@/domaine/calendrier';
import { horairesOuvertureDuJour } from '@/domaine/reglement';
import type { LigneFiche } from '@/domaine/assistant';
import type { Echec } from '@/domaine/resultat';
import type { ModificationFiche } from './modification';

/** Bouton d'un champ de la fiche : « + Nom du client » s'il manque, sa valeur (à changer d'un toucher) sinon. */
export function BoutonChamp({
  libelle,
  valeur,
  vide,
  onClick,
  disabled,
  className = '',
}: {
  libelle: string;
  valeur: string | null;
  /** Texte du bouton quand le champ manque : « + Nom du client ». */
  vide: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const manque = valeur === null;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={manque ? vide : `${libelle} : ${valeur}. Toucher pour changer`}
      className={`min-h-11 min-w-0 break-words rounded-xl border-2 px-3 text-left text-[15px] disabled:opacity-60 ${
        manque ? 'border-dashed border-accent bg-accent-doux/40 font-semibold text-accent' : 'border-transparent bg-segment-fond text-ink'
      } ${className}`}
    >
      {manque ? (
        vide
      ) : (
        <>
          <span className="block text-xs leading-tight text-ink-2">{libelle}</span>
          <span className="break-words font-semibold">{valeur}</span>
        </>
      )}
    </button>
  );
}

/**
 * Fenêtre au premier plan, ancrée en haut (comme le calendrier du formulaire) : étroite sur
 * téléphone, centrée et bornée sur tablette. Fermée par « Fermer », Échap ou un toucher à côté.
 */
export function FenetreChamp({
  titre,
  onFermer,
  refus,
  onReessayer,
  sortie,
  occupe,
  children,
}: {
  titre: string;
  onFermer: () => void;
  /** Panne du réseau ou du serveur pendant la vérification : montrée ICI, valeur saisie gardée. */
  refus: Echec | null;
  /** Absent quand réessayer ne peut rien changer : `sortie` est alors proposée à la place. */
  onReessayer: (() => void) | null;
  sortie?: ReactNode;
  /** Vérification en cours : la fenêtre ne se ferme pas (rien ne s'applique dans le dos du manager). */
  occupe: boolean;
  children: ReactNode;
}) {
  const fenetre = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = fenetre.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={fenetre}
      aria-label={titre}
      onClose={onFermer}
      onCancel={(e) => {
        if (occupe) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !occupe) e.currentTarget.close();
      }}
      className="fixed inset-0 mx-auto mb-auto mt-6 w-[calc(100%-1.5rem)] max-w-xl border-0 bg-transparent p-0 text-ink backdrop:bg-voile"
    >
      <div className="max-h-[92dvh] space-y-3 overflow-y-auto overscroll-contain rounded-2xl bg-surface p-4 shadow-xl">
        <p className="text-lg font-semibold text-ink">{titre}</p>
        {children}
        {occupe ? (
          <p role="status" className="text-[15px] text-ink-2">
            Vérification…
          </p>
        ) : null}
        {refus ? (
          <div className="space-y-2">
            <Alerte>{refus.message}</Alerte>
            {onReessayer ? (
              <Bouton variante="principal" onClick={onReessayer} className="w-full sm:w-auto">
                Réessayer
              </Bouton>
            ) : (
              sortie
            )}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => fenetre.current?.close()}
          disabled={occupe}
          className="min-h-12 w-full rounded-2xl bg-segment-fond text-base font-semibold text-ink disabled:opacity-60"
        >
          Fermer
        </button>
      </div>
    </dialog>
  );
}

export function ContenuNom({ initial, occupe, onValider }: { initial: string; occupe: boolean; onValider: (m: ModificationFiche) => void }) {
  const [valeur, setValeur] = useState(initial);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valeur.trim() !== '') onValider({ champ: 'client', valeur });
      }}
    >
      <label htmlFor="assistant-nom-client" className="block text-sm font-semibold text-ink">
        Nom du client
      </label>
      <input
        id="assistant-nom-client"
        autoFocus
        autoComplete="off"
        value={valeur}
        onChange={(e) => setValeur(e.target.value)}
        className="min-h-14 w-full rounded-2xl border-2 border-line-fort bg-surface px-3 text-lg text-ink"
      />
      <Bouton type="submit" variante="principal" disabled={occupe || valeur.trim() === ''} className="w-full">
        Valider
      </Bouton>
    </form>
  );
}

export function ContenuTelephone({
  initial,
  onValider,
}: {
  initial: string;
  onValider: (m: ModificationFiche) => void;
}) {
  const [valeur, setValeur] = useState(initial);
  return (
    <PaveTelephone libelle="Téléphone du client" telephone={valeur} onChange={setValeur} onValider={(t) => onValider({ champ: 'telephone', valeur: t })} />
  );
}

/** Jour et heure : la bande du formulaire, avec ses jours fermés grisés (LOI 3, niveau UI). */
export function ContenuRetrait({
  cal,
  refusCalendrier,
  onRecharger,
  dateInitiale,
  heureInitiale,
  occupe,
  onValider,
}: {
  cal: ContexteCalendrier | null;
  refusCalendrier: Echec | null;
  onRecharger: () => void;
  dateInitiale: string | null;
  heureInitiale: string | null;
  occupe: boolean;
  onValider: (m: ModificationFiche) => void;
}) {
  const [date, setDate] = useState<string | null>(dateInitiale);
  const [heure, setHeure] = useState(heureInitiale ?? '');
  if (!cal) {
    return refusCalendrier ? (
      <div className="space-y-2">
        <Alerte>{refusCalendrier.message}</Alerte>
        <Bouton variante="principal" onClick={onRecharger} className="w-full sm:w-auto">
          Réessayer
        </Bouton>
      </div>
    ) : (
      <p role="status" className="text-[15px] text-ink-2">
        Chargement du calendrier…
      </p>
    );
  }
  let ouverture: { ouverture: string; fermeture: string } | null = null;
  if (date) {
    try {
      ouverture = horairesOuvertureDuJour(date, cal.reglement.horairesOuverture);
    } catch {
      ouverture = null; // réglage illisible : le domaine refusera, avec son message
    }
  }
  return (
    <div className="space-y-3">
      <BandeRetrait
        aujourdhui={cal.aujourdhui}
        date={date}
        heure={heure}
        etatJour={(iso) => {
          const f = fermetureDuJour(iso, cal.joursFermes);
          return f ? { ferme: true, libelle: f.nature === 'hebdomadaire' ? undefined : f.libelle } : { ferme: false };
        }}
        horaires={ouverture}
        onDate={setDate}
        onHeure={setHeure}
      />
      <Bouton
        variante="principal"
        disabled={occupe || date === null}
        onClick={() => date !== null && onValider({ champ: 'retrait', date, heure: heure === '' ? null : heure })}
        className="w-full"
      >
        Valider
      </Bouton>
    </div>
  );
}

/** Quantité d'une ligne : le pavé du formulaire (grammes pour un produit au kilo). */
export function ContenuQuantite({
  ligne,
  index,
  initiale,
  onValider,
}: {
  ligne: LigneFiche;
  index: number;
  /** Quantité de la proposition (parts demandées, grammes…), que la fiche ne garde qu'en texte. */
  initiale: number | null;
  onValider: (m: ModificationFiche) => void;
}) {
  const [valeur, setValeur] = useState<number | null>(initiale);
  const kg = ligne.uniteQuantite === 'kg';
  return kg ? (
    <PaveDecimalPoids
      libelle={ligne.libelle}
      contexte="commande"
      grammes={valeur}
      onChange={setValeur}
      onValider={(g) => onValider({ champ: 'quantite', ligne: index, valeur: g })}
    />
  ) : (
    <PaveEntier
      libelle={ligne.libelle}
      contexte="commande"
      libelleUnite={ligne.uniteQuantite}
      quantite={valeur}
      onChange={setValeur}
      onValider={(q) => onValider({ champ: 'quantite', ligne: index, valeur: q })}
    />
  );
}
