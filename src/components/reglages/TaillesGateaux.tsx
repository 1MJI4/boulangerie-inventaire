'use client';

// src/components/reglages/TaillesGateaux.tsx
//
// Section « Tailles des gâteaux » de l'onglet Produits (R87) : le manager ouvre ou
// ferme une taille de gâteau du tarif (Fraisier 4P, Crème fraîche sous 6 parts…).
// Une ligne par gâteau, une case par taille (« 4P fermée » / « 6P ✓ »). Toucher une
// case ouvre la fenêtre de confirmation PAR-DESSUS la page (FenetreTaille.tsx).
// Libellés et prix tels que renvoyés par la route (catalogue) ; aucune règle ici.
// `ouvrir` : ouvre d'emblée la fenêtre de cette taille (fiche de l'assistant).

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alerte, Bouton, Carte, Chargement } from '@/components/ui';
import { Signalement } from '@/components/signalement';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, lireTailles, type EtatTaille, type GateauReglableVue } from './apiProduits';
import { CHAMP_FENETRE } from './Fenetre';
import { FenetreTailleGateau } from './FenetreTaille';
import { filtrerGateaux, noteTailleChangee, texteCaseTaille } from './formulaireAjout';

export function TaillesGateaux({
  onAccesPerdu: accesPerduParent,
  ouvrir = null,
  demandeId = null,
}: {
  onAccesPerdu: () => void;
  ouvrir?: { cle: string; fermer: boolean } | null;
  demandeId?: number | null;
}) {
  // Même patron que PrixDuTarif : la fonction du parent change à chaque affichage.
  const parent = useRef(accesPerduParent);
  useEffect(() => {
    parent.current = accesPerduParent;
  });
  const onAccesPerdu = useCallback(() => parent.current(), []);

  const [gateaux, setGateaux] = useState<GateauReglableVue[] | null>(null);
  const [echec, setEchec] = useState<Echec | null>(null);
  const [recherche, setRecherche] = useState('');
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [surligne, setSurligne] = useState<string | null>(null);
  const demandeTraitee = useRef<number | null>(null);

  const charger = useCallback(async () => {
    const r = await lireTailles();
    if (r.ok) {
      setGateaux(r.donnees.gateaux);
      setEchec(null);
    } else if (accesPerdu(r.code)) onAccesPerdu();
    else setEchec(r);
  }, [onAccesPerdu]);

  useEffect(() => {
    let annule = false;
    (async () => {
      await Promise.resolve();
      if (!annule) await charger();
    })();
    return () => {
      annule = true;
    };
  }, [charger]);

  // Demande venue de l'assistant : la fenêtre de cette taille s'ouvre dès que la liste est lue (une seule fois par demande).
  useEffect(() => {
    if (!ouvrir || demandeId === null || !gateaux || demandeTraitee.current === demandeId) return;
    demandeTraitee.current = demandeId;
    const cle = ouvrir.cle;
    if (!gateaux.some((g) => g.tailles.some((t) => t.cle === cle))) return;
    let annule = false;
    (async () => {
      await Promise.resolve();
      if (!annule) setOuverte(cle);
    })();
    return () => {
      annule = true;
    };
  }, [ouvrir, demandeId, gateaux]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    if (!surligne) return;
    document.getElementById(`taille-${surligne}`)?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setSurligne(null), 4000);
    return () => clearTimeout(t);
  }, [surligne]);

  const fait = (r: EtatTaille, libelle: string) => {
    // La réponse EST le nouvel état de la case : la liste se met à jour sans recharger.
    setGateaux((liste) =>
      liste
        ? liste.map((g) => ({ ...g, tailles: g.tailles.map((t) => (t.cle === r.cle ? { ...t, fermee: r.fermee } : t)) }))
        : liste,
    );
    setOuverte(null);
    setSurligne(r.cle);
    setNote(noteTailleChangee(libelle, r.fermee));
  };

  const reessayer = () => {
    setEchec(null);
    setGateaux(null);
    void charger();
  };

  const trouves = gateaux ? filtrerGateaux(gateaux, recherche) : [];
  const gateauOuvert = ouverte && gateaux ? gateaux.find((g) => g.tailles.some((t) => t.cle === ouverte)) : undefined;

  return (
    <section className="mb-8 border-b border-line pb-6">
      <h2 className="text-base font-semibold text-ink">Tailles des gâteaux</h2>
      <p className="mb-3 mt-0.5 text-sm text-ink-2">Touchez une taille pour la fermer ou la rouvrir. Le changement vaut tout de suite.</p>

      {echec ? (
        <Signalement
          signalement={echec}
          autreSortie={
            <Bouton variante="principal" onClick={reessayer}>
              Réessayer
            </Bouton>
          }
        />
      ) : !gateaux ? (
        <Chargement />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              inputMode="text"
              enterKeyHint="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un gâteau…"
              aria-label="Chercher un gâteau"
              autoComplete="off"
              className={`${CHAMP_FENETRE} min-w-0 flex-1 basis-48`}
            />
            {recherche !== '' ? (
              <Bouton className="min-h-12" onClick={() => setRecherche('')}>
                Effacer
              </Bouton>
            ) : null}
          </div>

          <div className="mt-3 grid gap-2">
            {trouves.length === 0 ? (
              <Carte className="p-3">
                <p className="text-base text-ink-2">Aucun gâteau trouvé. Essayez une autre partie du nom.</p>
              </Carte>
            ) : (
              trouves.map((g) => (
                <div key={g.surCommande + (g.gout ?? '')} className="grid gap-2 rounded-2xl bg-surface p-3">
                  <span className="text-base font-semibold text-ink">{g.libelle}</span>
                  <div className="flex flex-wrap gap-2">
                    {g.tailles.map((t) => (
                      <button
                        key={t.cle}
                        id={`taille-${t.cle}`}
                        type="button"
                        onClick={() => setOuverte(t.cle)}
                        aria-label={`${t.libelle} : ${t.fermee ? 'fermée, toucher pour rouvrir' : 'ouverte, toucher pour fermer'}`}
                        className={`min-h-12 rounded-2xl border-2 px-4 text-base ${
                          t.fermee ? 'border-bloquant bg-surface font-semibold text-bloquant' : 'border-transparent bg-segment-fond text-ink'
                        } ${surligne === t.cle ? 'ring-2 ring-accent' : ''}`}
                      >
                        {texteCaseTaille(t)}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {gateauOuvert && ouverte ? (
        <FenetreTailleGateau
          key={ouverte}
          gateau={gateauOuvert}
          cle={ouverte}
          onFermer={() => setOuverte(null)}
          onFait={fait}
          onAccesPerdu={onAccesPerdu}
          onEtatChange={() => void charger()}
        />
      ) : null}

      {note ? (
        <div className="sans-impression fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 w-[min(calc(100%-1.5rem),28rem)] -translate-x-1/2 shadow-lg">
          <Alerte ton="ok">{note}</Alerte>
        </div>
      ) : null}
    </section>
  );
}
