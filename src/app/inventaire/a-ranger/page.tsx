'use client';

// src/app/inventaire/a-ranger/page.tsx
//
// Produits ajoutés par un vendeur pendant le comptage (propriétaire, 29/11/2026).
// Le manager arrive ici par la notification « Nouveau produit à ranger » ou par
// le bandeau de l'écran Inventaire. Pour chaque produit : corriger le nom si
// besoin, toucher son rayon (il se place à la fin de ce rayon sur la feuille de
// comptage), ou le retirer s'il a été ajouté par erreur.
//
// LOI 10 : liste d'INVENTAIRE uniquement. Aucune règle ici : le serveur valide.

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Alerte, Carte, Chargement, Entete, EtatVide } from '@/components/ui';
import { trierCategories } from '@/lib/postes';

type Produit = { id: number; nom: string; categorie: string; unite?: string; aRanger?: boolean };

const MESSAGE_RESEAU = 'Enregistrement impossible pour le moment. Vérifiez le réseau, puis réessayez.';

export default function ProduitsARanger() {
  const [aRanger, setARanger] = useState<Produit[]>([]);
  const [rayons, setRayons] = useState<string[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurChargement, setErreurChargement] = useState(false);
  /** Nom en cours de correction, par produit. */
  const [noms, setNoms] = useState<Record<number, string>>({});
  /** Refus affiché sur la carte du produit concerné (là où l'on regarde). */
  const [refus, setRefus] = useState<Record<number, string>>({});
  const [enCours, setEnCours] = useState<number | null>(null);
  const [aRetirer, setARetirer] = useState<number | null>(null);
  /** Ce qui vient d'être fait, dit en clair : un toucher a toujours un effet visible. */
  const [faits, setFaits] = useState<string[]>([]);

  const charger = useCallback(async () => {
    setChargement(true);
    setErreurChargement(false);
    try {
      const reponse = await fetch('/api/produits');
      if (!reponse.ok) throw new Error('réponse invalide');
      const produits = (await reponse.json()) as Produit[];
      setARanger(produits.filter((p) => p.aRanger));
      // Les rayons proposés sont ceux qui existent déjà sur la feuille (donnée).
      setRayons(trierCategories([...new Set(produits.filter((p) => !p.aRanger).map((p) => p.categorie))]));
    } catch {
      setErreurChargement(true);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const envoyer = async (produit: Produit, corps: Record<string, unknown>, fait: string) => {
    if (enCours !== null) return;
    setEnCours(produit.id);
    setRefus((r) => ({ ...r, [produit.id]: '' }));
    try {
      const reponse = await fetch('/api/produits/hors-liste', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: produit.id, ...corps }),
      });
      const retour = await reponse.json().catch(() => null);
      if (!reponse.ok) {
        setRefus((r) => ({ ...r, [produit.id]: typeof retour?.message === 'string' ? retour.message : MESSAGE_RESEAU }));
        return;
      }
      setARanger((liste) => liste.filter((p) => p.id !== produit.id));
      setFaits((f) => [fait, ...f]);
      setARetirer(null);
    } catch {
      setRefus((r) => ({ ...r, [produit.id]: MESSAGE_RESEAU }));
    } finally {
      setEnCours(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <Entete
        titre="Produits à ranger"
        sousTitre="Ajoutés par un vendeur pendant le comptage. Touchez le rayon de chaque produit."
      />

      {faits.length > 0 ? (
        <ul role="status" className="mb-3 space-y-1">
          {faits.map((f, i) => (
            <li key={`${f}-${i}`} className="rounded-2xl bg-ok-doux px-4 py-2.5 text-[15px] font-medium text-ink">
              {f}
            </li>
          ))}
        </ul>
      ) : null}

      {chargement ? (
        <Chargement libelle="Chargement des produits…" />
      ) : erreurChargement ? (
        <Alerte>
          Les produits n’ont pas pu être chargés. Vérifiez le réseau.{' '}
          <button type="button" onClick={() => void charger()} className="underline underline-offset-2">
            Recharger
          </button>
        </Alerte>
      ) : aRanger.length === 0 ? (
        <Carte>
          <EtatVide
            titre="Aucun produit à ranger"
            detail="Quand un vendeur ajoute un produit pendant le comptage, il apparaît ici."
            action={
              <Link
                href="/inventaire"
                className="inline-flex min-h-11 items-center rounded-2xl bg-segment-fond px-4 text-[15px] font-semibold text-ink"
              >
                Retour à l’inventaire
              </Link>
            }
          />
        </Carte>
      ) : (
        <ul className="space-y-3">
          {aRanger.map((produit) => {
            const nom = noms[produit.id] ?? produit.nom;
            const occupe = enCours === produit.id;
            return (
              <li key={produit.id} className="rounded-2xl bg-surface p-4">
                <label htmlFor={`nom-${produit.id}`} className="block text-sm text-ink-2">
                  Nom {produit.unite === 'kg' ? '· se compte au poids (kg)' : '· se compte à la pièce'}
                </label>
                <input
                  id={`nom-${produit.id}`}
                  type="text"
                  value={nom}
                  maxLength={60}
                  autoComplete="off"
                  onChange={(e) => setNoms((n) => ({ ...n, [produit.id]: e.target.value }))}
                  className="mt-1 min-h-12 w-full rounded-2xl bg-segment-fond px-3.5 text-lg font-semibold text-ink focus:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
                />

                <p className="mt-3 text-sm text-ink-2">Dans quel rayon ?</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {rayons.map((rayon) => (
                    <button
                      key={rayon}
                      type="button"
                      disabled={occupe}
                      onClick={() =>
                        void envoyer(produit, { categorie: rayon, nom }, `« ${nom.trim() || produit.nom} » est rangé dans ${rayon}.`)
                      }
                      className="min-h-12 rounded-2xl bg-accent px-4 text-base font-semibold text-accent-texte disabled:opacity-50"
                    >
                      {rayon}
                    </button>
                  ))}
                </div>

                {refus[produit.id] ? (
                  <p role="alert" className="mt-3 rounded-2xl bg-alerte-doux p-3 text-[15px] text-ink">
                    {refus[produit.id]}
                  </p>
                ) : null}

                <div className="mt-3 border-t border-line pt-3">
                  {aRetirer === produit.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 flex-1 text-[15px] text-ink">Retirer « {produit.nom} » de la liste ?</p>
                      <button
                        type="button"
                        onClick={() => setARetirer(null)}
                        className="min-h-11 rounded-2xl bg-segment-fond px-4 text-[15px] font-semibold text-ink"
                      >
                        Non
                      </button>
                      <button
                        type="button"
                        disabled={occupe}
                        onClick={() => void envoyer(produit, { retirer: true }, `« ${produit.nom} » est retiré de la liste.`)}
                        className="min-h-11 rounded-2xl bg-alerte px-4 text-[15px] font-semibold text-white disabled:opacity-50"
                      >
                        Oui, retirer
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setARetirer(produit.id)}
                      className="min-h-11 rounded-2xl px-2 text-[15px] font-medium text-ink-2 hover:text-ink"
                    >
                      Ajouté par erreur · retirer
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
