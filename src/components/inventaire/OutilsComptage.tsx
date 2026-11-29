'use client';

// src/components/inventaire/OutilsComptage.tsx
//
// Trois aides du comptage du soir (propriétaire, 29/11/2026) :
//
//   - l'explication courte de « Pas sorti » : montrée UNE fois par appareil au
//     premier comptage, puis à la demande (bouton « ? » du pavé) ;
//   - « Comme hier » : marque d'un geste les produits pas sortis au dernier
//     soir compté — seulement ceux qui ne sont pas encore comptés ce soir ;
//   - « Produit absent de la liste » : le vendeur écrit le nom, le produit est
//     compté le soir même et le manager le range ensuite.
//
// Toutes les fenêtres s'ouvrent au premier plan (<dialog>), jamais en haut de
// page : la réponse à un geste apparaît là où l'on regarde.
// Aucune règle ici : le nom est validé par le serveur (domaine).

import { useEffect, useRef, useState } from 'react';
import type { Produit } from '@/lib/useSaisieJournee';
import type { Unite } from '@/domaine/types';

// « v2 » (29/11/2026) : l'explication annonce aussi « Produit absent de la liste » ;
// les appareils qui avaient vu la première la revoient une fois.
const CLE_AIDE_VUE = 'boulangerie:aide-comptage:v2';

/** Vrai tant que l'explication n'a jamais été fermée sur cet appareil. */
export function aidePasSortiJamaisVue(): boolean {
  try {
    return window.localStorage.getItem(CLE_AIDE_VUE) === null;
  } catch {
    return false; // navigation privée : on ne la remontre pas à chaque fois
  }
}

function noterAideVue() {
  try {
    window.localStorage.setItem(CLE_AIDE_VUE, '1');
  } catch {
    /* un confort, jamais un prérequis */
  }
}

const CADRE_FENETRE =
  'fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-md border-0 bg-transparent p-0 text-ink backdrop:bg-voile';
const BOUTON_PRINCIPAL =
  'inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent px-4 text-base font-semibold text-accent-texte disabled:opacity-50';
const BOUTON_SECONDAIRE =
  'inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-segment-fond px-4 text-base font-semibold text-ink';

/** Ouvre / ferme un <dialog> natif selon `ouverte`. */
function useFenetre(ouverte: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouverte && !d.open) d.showModal();
    if (!ouverte && d.open) d.close();
  }, [ouverte]);
  return ref;
}

/* ------------------------------------------------------------ Explication */

export function AidePasSorti({ ouverte, onFermer }: { ouverte: boolean; onFermer: () => void }) {
  const ref = useFenetre(ouverte);
  const fermer = () => {
    noterAideVue();
    onFermer();
  };
  return (
    <dialog ref={ref} aria-labelledby="aide-pas-sorti-titre" onClose={fermer} className={CADRE_FENETRE}>
      <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-surface p-5 shadow-xl">
        <h2 id="aide-pas-sorti-titre" className="text-xl font-semibold text-ink">
          Deux nouveautés au comptage
        </h2>
        <h3 className="mt-3 text-base font-semibold text-ink">1. Le bouton « Pas sorti »</h3>
        <p className="mt-1 text-base text-ink-2">Quand il n’y a rien en rayon, il y a deux cas. Dites lequel :</p>
        <dl className="mt-3 space-y-2">
          <div className="rounded-2xl bg-surface-2 p-3">
            <dt className="text-base font-semibold text-ink">Plus rien · 0</dt>
            <dd className="text-[15px] text-ink-2">Il y en avait aujourd’hui, tout est parti.</dd>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3">
            <dt className="text-base font-semibold text-ink">Pas sorti</dt>
            <dd className="text-[15px] text-ink-2">On n’en a pas fait ou pas mis en rayon aujourd’hui.</dd>
          </div>
        </dl>
        <p className="mt-3 text-[15px] text-ink-2">
          Ça aide le manager à savoir quoi produire : un produit tout vendu, il en faut peut-être plus ; un produit pas
          sorti, non.
        </p>
        <h3 className="mt-4 text-base font-semibold text-ink">2. Un produit qui n’est pas dans la liste ?</h3>
        <p className="mt-1 text-[15px] text-ink-2">
          Touchez <span className="font-semibold text-ink">« + Produit absent de la liste »</span>, écrivez son nom et
          comptez-le tout de suite. Le manager est prévenu et le range dans son rayon.
        </p>
        <button type="button" onClick={fermer} className={`mt-4 ${BOUTON_PRINCIPAL}`}>
          Compris
        </button>
      </div>
    </dialog>
  );
}

/* ------------------------------------------------------- Barre des outils */

export function BarreOutilsComptage({
  nbCommeHier,
  onCommeHier,
  onAjouterProduit,
  className = '',
}: {
  /** Produits pas sortis au dernier soir compté ET pas encore comptés ce soir. */
  nbCommeHier: number;
  onCommeHier: () => void;
  onAjouterProduit: () => void;
  className?: string;
}) {
  const [confirme, setConfirme] = useState<number | null>(null);
  return (
    <div className={`sans-impression flex flex-wrap gap-2 ${className}`}>
      {nbCommeHier > 0 ? (
        <button
          type="button"
          onClick={() => {
            setConfirme(nbCommeHier);
            onCommeHier();
          }}
          className="min-h-11 min-w-0 flex-1 rounded-2xl bg-segment-fond px-3 text-[15px] font-semibold text-ink active:bg-surface-2"
        >
          Pas sortis comme la dernière fois · {nbCommeHier}
        </button>
      ) : confirme !== null ? (
        // Le geste a eu un effet : on le dit là où le bouton était.
        <p role="status" className="flex min-h-11 min-w-0 flex-1 items-center rounded-2xl bg-surface px-3 text-[15px] text-ink-2">
          {confirme} {confirme > 1 ? 'produits marqués' : 'produit marqué'} « pas sorti ». Corrigez ceux qui ont changé.
        </p>
      ) : null}
      <button
        type="button"
        onClick={onAjouterProduit}
        className="min-h-11 min-w-0 flex-1 rounded-2xl bg-segment-fond px-3 text-[15px] font-semibold text-ink active:bg-surface-2"
      >
        + Produit absent de la liste
      </button>
    </div>
  );
}

/* ----------------------------------------------------- Ajout d'un produit */

type Refus = { message: string; code?: string; valeurProposee?: unknown };

const MESSAGE_RESEAU =
  'Pas de réseau : le produit n’a pas pu être ajouté. Notez-le sur papier et réessayez dès que le réseau revient.';

export function FenetreAjoutProduit({
  ouverte,
  onFermer,
  onAjoute,
  onChercher,
}: {
  ouverte: boolean;
  onFermer: () => void;
  /** Le produit est créé : l'écran l'ajoute à la liste et ouvre sa saisie. */
  onAjoute: (produit: Produit) => void;
  /** Le produit existait déjà : l'écran lance la recherche sur son nom. */
  onChercher: (nom: string) => void;
}) {
  const ref = useFenetre(ouverte);
  const [nom, setNom] = useState('');
  const [unite, setUnite] = useState<Unite>('piece');
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<Refus | null>(null);

  const fermer = () => {
    setNom('');
    setUnite('piece');
    setRefus(null);
    onFermer();
  };

  const ajouter = async () => {
    if (envoi) return;
    setEnvoi(true);
    setRefus(null);
    try {
      const reponse = await fetch('/api/produits/hors-liste', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nom, unite }),
      });
      const corps = await reponse.json().catch(() => null);
      if (!reponse.ok || !corps?.produit) {
        setRefus({
          message: typeof corps?.message === 'string' ? corps.message : MESSAGE_RESEAU,
          code: typeof corps?.code === 'string' ? corps.code : undefined,
          valeurProposee: corps?.valeurProposee,
        });
        return;
      }
      onAjoute(corps.produit as Produit);
      fermer();
    } catch {
      setRefus({ message: MESSAGE_RESEAU });
    } finally {
      setEnvoi(false);
    }
  };

  const dejaDansListe = refus?.code === 'ERR_PRODUIT_DEJA_DANS_LISTE' && typeof refus.valeurProposee === 'string';

  return (
    <dialog
      ref={ref}
      aria-labelledby="ajout-produit-titre"
      onClose={fermer}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className={CADRE_FENETRE}
    >
      <form
        className="rounded-3xl bg-surface p-5 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          void ajouter();
        }}
      >
        <h2 id="ajout-produit-titre" className="text-xl font-semibold text-ink">
          Produit absent de la liste
        </h2>
        <p className="mt-1 text-[15px] text-ink-2">
          Écrivez son nom : vous pourrez le compter tout de suite. Le manager sera prévenu et le rangera dans son rayon.
        </p>

        <label htmlFor="ajout-produit-nom" className="mt-4 block text-sm font-medium text-ink-2">
          Nom du produit
        </label>
        <input
          id="ajout-produit-nom"
          type="text"
          value={nom}
          onChange={(e) => {
            setNom(e.target.value);
            setRefus(null);
          }}
          maxLength={60}
          autoComplete="off"
          autoFocus
          className="mt-1 min-h-12 w-full rounded-2xl bg-segment-fond px-3.5 text-base text-ink placeholder:text-ink-3 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/40"
        />

        {/* LOI 2 : l'unité est dite par le vendeur, jamais devinée d'après le nom. */}
        <fieldset className="mt-4">
          <legend className="text-sm font-medium text-ink-2">Il se compte…</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {(
              [
                { valeur: 'piece', libelle: 'À la pièce' },
                { valeur: 'kg', libelle: 'Au poids (kg)' },
              ] as const
            ).map((o) => (
              <button
                key={o.valeur}
                type="button"
                aria-pressed={unite === o.valeur}
                onClick={() => setUnite(o.valeur)}
                className={`min-h-12 rounded-2xl px-3 text-base font-semibold ${
                  unite === o.valeur ? 'bg-accent text-accent-texte' : 'bg-segment-fond text-ink'
                }`}
              >
                {o.libelle}
              </button>
            ))}
          </div>
        </fieldset>

        {refus ? (
          <div role="alert" className="mt-4 rounded-2xl bg-alerte-doux p-3 text-[15px] text-ink">
            <p>{refus.message}</p>
            {dejaDansListe ? (
              <button
                type="button"
                onClick={() => {
                  onChercher(refus.valeurProposee as string);
                  fermer();
                }}
                className={`mt-2 ${BOUTON_SECONDAIRE}`}
              >
                Chercher « {refus.valeurProposee as string} »
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={fermer} className={BOUTON_SECONDAIRE}>
            Annuler
          </button>
          <button type="submit" disabled={envoi || nom.trim() === ''} className={BOUTON_PRINCIPAL}>
            {envoi ? 'Ajout…' : 'Ajouter et compter'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/* ------------------------------------- Produits à compter en dernier (code couleur) */

const CLE_CONSIGNE_FIN = 'boulangerie:consigne-a-la-fin:';

/** Vrai si le rappel du début n'a pas encore été montré ce jour-là sur cet appareil. */
export function consigneALaFinAMontrer(date: string): boolean {
  try {
    return window.localStorage.getItem(CLE_CONSIGNE_FIN + date) === null;
  } catch {
    return false;
  }
}

function noterConsigneVue(date: string) {
  try {
    // Un seul jour gardé : les anciens rappels ne s'entassent pas.
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const cle = window.localStorage.key(i);
      if (cle?.startsWith(CLE_CONSIGNE_FIN)) window.localStorage.removeItem(cle);
    }
    window.localStorage.setItem(CLE_CONSIGNE_FIN + date, '1');
  } catch {
    /* un confort, jamais un prérequis */
  }
}

const PHRASE_CODE_COULEUR = 'Regardez le code couleur : ne comptez que ce qui va vraiment rester.';

/** Rappel du début du comptage : ces produits se comptent en dernier. */
export function ConsigneALaFin({
  ouverte,
  date,
  noms,
  onFermer,
}: {
  ouverte: boolean;
  date: string;
  noms: string[];
  onFermer: () => void;
}) {
  const ref = useFenetre(ouverte);
  const fermer = () => {
    noterConsigneVue(date);
    onFermer();
  };
  return (
    <dialog ref={ref} aria-labelledby="consigne-fin-titre" onClose={fermer} className={CADRE_FENETRE}>
      <div className="rounded-3xl bg-surface p-5 shadow-xl">
        <h2 id="consigne-fin-titre" className="text-xl font-semibold text-ink">
          À compter en dernier
        </h2>
        <ul className="mt-3 space-y-1.5">
          {noms.map((nom) => (
            <li key={nom} className="rounded-2xl bg-surface-2 px-3 py-2 text-base font-semibold text-ink">
              {nom}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-base text-ink-2">Gardez-les pour la fin. {PHRASE_CODE_COULEUR}</p>
        <button type="button" onClick={fermer} className={`mt-4 ${BOUTON_PRINCIPAL}`}>
          Compris
        </button>
      </div>
    </dialog>
  );
}

/** Le même rappel, sur la page où se trouvent ces produits. */
export function RappelALaFin({ noms, className = '' }: { noms: string[]; className?: string }) {
  if (noms.length === 0) return null;
  return (
    <p role="note" className={`sans-impression rounded-2xl bg-accent-doux px-3 py-2 text-[15px] text-ink ${className}`}>
      <span className="font-semibold">{noms.join(', ')} : à compter en dernier.</span> {PHRASE_CODE_COULEUR}
    </p>
  );
}
