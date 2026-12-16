'use client';

// src/components/FenetrePrevisionsManquantes.tsx
//
// R85 — Pas d'impression tant qu'un produit obligatoire n'est pas précisé
// (propriétaire, 15/12/2026). La fenêtre ne fait pas la leçon : elle met sous les
// doigts les champs qui manquent, et un seul bouton enregistre puis imprime.
// Le pâtissier, seul la nuit, garde une sortie : imprimer avec « ? » à la place.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bouton } from '@/components/ui';
import { completerPrevision, seulementLaCommande, type PrevisionAControler } from '@/domaine/previsionsObligatoires';
import { preremplirCommandes } from '@/domaine/commandesFournil';
import { sePlanifieEnPlateaux } from '@/domaine/plateaux';
import { nouvelIdSaisie } from '@/lib/inventaire/controles';
import { nettoyerQuantite } from '@/lib/useSaisieJournee';

function Cadre({ titre, sousTitre, onFermer, children, pied }: {
  titre: string;
  sousTitre: string;
  onFermer: () => void;
  children?: ReactNode;
  pied: ReactNode;
}) {
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer();
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [onFermer]);

  return (
    // En haut sur téléphone : le clavier prend la moitié basse de l'écran.
    <div className="sans-impression fixed inset-0 z-[60] flex items-start justify-center bg-voile p-3 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titre-previsions-manquantes"
        className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-surface shadow-[0_20px_60px_rgba(0,0,0,0.3)]"
      >
        <div className="px-5 pb-3 pt-5">
          <h2 id="titre-previsions-manquantes" className="text-lg font-semibold text-ink text-balance">
            {titre}
          </h2>
          <p className="mt-1 text-sm text-ink-2 text-pretty">{sousTitre}</p>
        </div>
        {children}
        <div className="flex flex-col gap-2 border-t border-line px-5 py-4">{pied}</div>
      </div>
    </div>
  );
}

export function FenetrePrevisionsManquantes({
  titre,
  date,
  produits,
  onEnregistre,
  onFermer,
  onImprimerSans,
}: {
  /** Message du domaine (ERR_PREVISION_OBLIGATOIRE). */
  titre: string;
  date: string;
  produits: readonly PrevisionAControler[];
  /** `confirmes` : produits où « 0 » veut dire « rien de plus que la commande ». */
  onEnregistre: (confirmes: number[]) => void;
  onFermer: () => void;
  /** Sortie du pâtissier ; absente pour le manager. */
  onImprimerSans?: () => void;
}) {
  const [valeurs, setValeurs] = useState<Record<number, string>>({});
  const [envoi, setEnvoi] = useState(false);
  const [signaleVides, setSignaleVides] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champs = useRef(new Map<number, HTMLInputElement>());

  const vides = produits.filter((p) => (valeurs[p.id] ?? '') === '');

  const ecrire = (id: number, v: string) => {
    setErreur(null);
    setValeurs((prec) => ({ ...prec, [id]: nettoyerQuantite(v) }));
  };

  const enregistrer = async () => {
    if (envoi) return;
    if (vides.length > 0) {
      // Le bouton répond toujours : il mène au premier champ encore vide.
      setSignaleVides(true);
      champs.current.get(vides[0].id)?.focus();
      return;
    }
    setEnvoi(true);
    setErreur(null);
    try {
      const reponse = await fetch('/api/inventaires', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateInventaire: date,
          inventaires: produits.map((p) => {
            const { quantitePrevue, quantiteCommande } = completerPrevision(p, Number(valeurs[p.id]));
            return {
              produitId: p.id,
              unite: 'piece',
              saisieId: nouvelIdSaisie(),
              saisiLe: new Date().toISOString(),
              quantitePrevue,
              ...(quantiteCommande === null ? {} : { quantiteCommande }),
            };
          }),
        }),
      });
      if (!reponse.ok) {
        const corps = await reponse.json().catch(() => null);
        throw new Error(typeof corps?.message === 'string' ? corps.message : '');
      }
      onEnregistre(produits.filter((p) => seulementLaCommande(p) && Number(valeurs[p.id]) === 0).map((p) => p.id));
    } catch (e) {
      // Panne réseau : le texte du navigateur n'est pas pour un employé (LOI 9).
      const metier = e instanceof Error && !(e instanceof TypeError) ? e.message : '';
      setErreur(metier || 'Les quantités ne sont pas parties. Vérifiez la connexion, puis touchez de nouveau le bouton.');
      setEnvoi(false);
    }
  };

  const suivant = (index: number) => {
    const p = produits[index + 1];
    if (p) champs.current.get(p.id)?.focus();
    else void enregistrer();
  };

  return (
    <Cadre
      titre={titre}
      sousTitre="Une quantité pour chacun, ou 0 s’il n’y en a pas, et la feuille s’imprime."
      onFermer={onFermer}
      pied={
        <>
          {erreur ? (
            <p role="alert" className="text-sm font-medium text-alerte">
              {erreur}
            </p>
          ) : null}
          <Bouton variante="principal" className="w-full" onClick={() => void enregistrer()} disabled={envoi}>
            {envoi ? 'Enregistrement…' : 'Enregistrer et imprimer'}
          </Bouton>
          {onImprimerSans ? (
            <Bouton variante="secondaire" className="w-full" onClick={onImprimerSans} disabled={envoi}>
              Imprimer avec « ? » à la place
            </Bouton>
          ) : null}
          <Bouton variante="discret" className="w-full" onClick={onFermer} disabled={envoi}>
            Fermer sans imprimer
          </Bouton>
        </>
      }
    >
      <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        {produits.map((p, index) => {
          const valeur = valeurs[p.id] ?? '';
          const plateaux = sePlanifieEnPlateaux(p.piecesParPlateau);
          const commandees = p.quantiteCommande ?? p.commandeAuto ?? 0;
          const { facultatif } =
            p.quantiteCommande === null
              ? preremplirCommandes(p.commandeAuto ?? 0, plateaux ? (p.piecesParPlateau ?? 0) : 0)
              : { facultatif: 0 };
          const ajoutees = commandees - facultatif;
          const aRemplir = signaleVides && valeur === '';
          return (
            <li key={p.id} className="flex items-center gap-2.5 border-b border-line px-5 py-2 last:border-b-0">
              <label htmlFor={`manquant-${p.id}`} className="min-w-0 flex-1 text-[15px] leading-snug text-ink">
                {p.nom}
                {ajoutees > 0 ? (
                  <span className="chiffres block text-xs text-ink-2">
                    pour le magasin (+ {ajoutees} en commande, déjà compté{ajoutees > 1 ? 's' : ''})
                  </span>
                ) : null}
                {facultatif > 0 ? (
                  <span className="chiffres block text-xs text-ink-2">
                    {facultatif} en commande, pas ajouté{facultatif > 1 ? 's' : ''}
                  </span>
                ) : null}
                {aRemplir ? <span className="block text-xs font-semibold text-attention">à remplir</span> : null}
              </label>
              <button
                type="button"
                onClick={() => ecrire(p.id, valeur === '0' ? '' : '0')}
                aria-pressed={valeur === '0'}
                aria-label={`${p.nom} : 0, pas cette fois`}
                className={`chiffres h-11 w-11 shrink-0 rounded-xl border text-sm font-medium ${
                  valeur === '0' ? 'border-transparent bg-accent-doux text-accent' : 'border-line text-ink-2'
                }`}
              >
                0
              </button>
              <span className="flex w-20 shrink-0 flex-col items-center">
                <input
                  id={`manquant-${p.id}`}
                  ref={(el) => {
                    if (el) champs.current.set(p.id, el);
                    else champs.current.delete(p.id);
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  enterKeyHint={index === produits.length - 1 ? 'done' : 'next'}
                  autoFocus={index === 0}
                  value={valeur}
                  onChange={(e) => ecrire(p.id, e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      suivant(index);
                    }
                  }}
                  placeholder="—"
                  className={`chiffres h-11 w-full rounded-xl border text-center text-base focus:border-accent focus:outline-none ${
                    valeur === '' ? 'border-accent/60 bg-accent-doux text-ink-2' : 'border-transparent bg-segment-fond font-medium text-ink'
                  } ${aRemplir ? 'ring-2 ring-attention' : ''}`}
                />
                {plateaux ? <span className="text-xs font-medium text-ink-2">plateaux</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </Cadre>
  );
}

/** Le serveur n'a pas répondu : on ne sait pas si tout est rempli, donc on n'imprime pas. */
export function FenetreVerificationImpossible({ onReessayer, onFermer, onImprimerSans }: {
  onReessayer: () => void;
  onFermer: () => void;
  onImprimerSans?: () => void;
}) {
  return (
    <Cadre
      titre="Impossible de vérifier les quantités"
      sousTitre="Vérifiez la connexion, puis réessayez : la feuille ne s’imprime pas tant qu’on ne sait pas s’il manque un produit."
      onFermer={onFermer}
      pied={
        <>
          <Bouton variante="principal" className="w-full" onClick={onReessayer} autoFocus>
            Réessayer
          </Bouton>
          {onImprimerSans ? (
            <Bouton variante="secondaire" className="w-full" onClick={onImprimerSans}>
              Imprimer quand même
            </Bouton>
          ) : null}
          <Bouton variante="discret" className="w-full" onClick={onFermer}>
            Fermer sans imprimer
          </Bouton>
        </>
      }
    />
  );
}
