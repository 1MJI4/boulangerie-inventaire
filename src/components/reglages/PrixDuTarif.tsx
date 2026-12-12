'use client';

// src/components/reglages/PrixDuTarif.tsx
//
// Section « Prix du tarif » de l'onglet Produits (R81) : le manager cherche un
// produit du catalogue de commande (importé ou ajouté) et change son prix, valable
// dès demain. Sur cet écran, le manager doit pouvoir retrouver un produit et
// changer son prix sans réfléchir : une recherche, un toucher, un prix, un prénom.
//
// La liste se lit UNE fois à l'ouverture ; le filtre se fait à l'écran
// (`filtrerPrixTarif`). Les prix s'affichent tels que la route les renvoie,
// formatés par `formaterEuros`, jamais recalculés. Noms, rayons et
// sous-catégories à la lettre (LOI 5). Ni renommer ni retirer ici.
// Fenêtre et refus PAR-DESSUS la page (Fenetre.tsx) ; succès au premier plan.

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrenomPreselectionne } from '@/components/AppareilManager';
import { Alerte, Bouton, Carte, Chargement } from '@/components/ui';
import { Signalement } from '@/components/signalement';
import { formaterEuros } from '@/domaine/argent';
import { dateDuJour } from '@/lib/dateProduction';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, changerPrixTarif, lirePrixTarif, type LignePrixTarif, type PrixChange } from './apiProduits';
import { CHAMP_FENETRE, ChampPar, ChampPrix, Fenetre, RefusAffiche, focaliserPrenom, sortieSansCible } from './Fenetre';
import { filtrerPrixTarif, libelleDuPrix, quandProchainPrix, refusPrenomVide } from './formulaireAjout';

/** Au-delà, la liste deviendrait illisible au doigt : on demande de préciser. */
const RESULTATS_MAX = 30;

/**
 * « Demain : X € » ou « À partir du JJ/MM/AAAA : X € » (quandProchainPrix), d'après la date
 * renvoyée par la route et la date du jour du magasin (dateDuJour, fuseau de Bruxelles).
 */
function texteProchainPrix(ligne: LignePrixTarif): string | null {
  if (ligne.prochainPrixCentimes === null) return null;
  const quand = quandProchainPrix(ligne.prochainPrixLe, dateDuJour());
  return quand === null ? null : `${quand} : ${formaterEuros(ligne.prochainPrixCentimes)}`;
}

/** Le prix d'une ligne, tel que renvoyé (formaterEuros) suivi de son libellé (« le kilo »). */
function PrixLigne({ centimes, ligne, grand = false }: { centimes: number; ligne: LignePrixTarif; grand?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className={`chiffres font-semibold text-ink ${grand ? 'text-2xl font-bold' : 'text-lg'}`}>{formaterEuros(centimes)}</span>
      <span className="text-sm text-ink-2">{libelleDuPrix(ligne)}</span>
    </span>
  );
}

export function PrixDuTarif({
  onAccesPerdu: accesPerduParent,
  onPrixChange,
  version = 0,
}: {
  onAccesPerdu: () => void;
  /** Après un changement réussi : le parent relit sa propre liste (produits ajoutés). */
  onPrixChange?: (r: PrixChange) => void;
  /** Change quand la liste des produits ajoutés a été modifiée : la liste des prix est relue. */
  version?: number;
}) {
  // Même patron que la liste des produits ajoutés : la fonction du parent change à chaque affichage.
  const parent = useRef(accesPerduParent);
  useEffect(() => {
    parent.current = accesPerduParent;
  });
  const onAccesPerdu = useCallback(() => parent.current(), []);

  const [produits, setProduits] = useState<LignePrixTarif[] | null>(null);
  const [echec, setEchec] = useState<Echec | null>(null);
  const [recherche, setRecherche] = useState('');
  const [ouverte, setOuverte] = useState<LignePrixTarif | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [surligne, setSurligne] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const r = await lirePrixTarif();
    if (r.ok) {
      setProduits(r.donnees.produits);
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
    // `version` : relire après une modification faite dans la liste des produits ajoutés (recherche gardée).
  }, [charger, version]);

  // Note de succès : visible quelques secondes, au premier plan.
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);

  // La ligne changée est mise en évidence et ramenée sous les yeux.
  useEffect(() => {
    if (!surligne) return;
    document.getElementById(`tarif-${surligne}`)?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setSurligne(null), 4000);
    return () => clearTimeout(t);
  }, [surligne]);

  const change = (r: PrixChange) => {
    // La réponse EST la ligne relue (PrixChange étend LignePrixTarif) : elle remplace l'ancienne, sans recharger.
    setProduits((liste) => (liste ? liste.map((l) => (l.cleCatalogue === r.cleCatalogue ? r : l)) : liste));
    setOuverte(null);
    setSurligne(r.cleCatalogue);
    setNote(
      r.remplacePrixPrevuCentimes !== null
        ? `Prix changé — valable dès demain. Il remplace le prix prévu de ${formaterEuros(r.remplacePrixPrevuCentimes)}.`
        : 'Prix changé — valable dès demain',
    );
    onPrixChange?.(r);
  };

  // « Réessayer » : retour immédiat à l'état de chargement, puis nouvelle lecture.
  const reessayer = () => {
    setEchec(null);
    setProduits(null);
    void charger();
  };

  const trouves = produits ? filtrerPrixTarif(produits, recherche) : [];
  const assezDeLettres = recherche.trim().length >= 2;

  return (
    <section className="mb-8 border-b border-line pb-6">
      <h2 className="text-base font-semibold text-ink">Prix du tarif</h2>
      <p className="mb-3 mt-0.5 text-sm text-ink-2">Cherchez un produit pour changer son prix. Le nouveau prix vaut dès demain.</p>

      {echec ? (
        <Signalement
          signalement={echec}
          autreSortie={
            <Bouton variante="principal" onClick={reessayer}>
              Réessayer
            </Bouton>
          }
        />
      ) : !produits ? (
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
              placeholder="Nom ou rayon du produit"
              aria-label="Chercher un produit du tarif"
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
            {!assezDeLettres ? null : trouves.length === 0 ? (
              <Carte className="p-3">
                <p className="text-base text-ink-2">Aucun produit trouvé. Essayez une autre partie du nom, ou le rayon.</p>
              </Carte>
            ) : (
              <>
                {trouves.slice(0, RESULTATS_MAX).map((l) => (
                  <button
                    key={l.cleCatalogue}
                    id={`tarif-${l.cleCatalogue}`}
                    type="button"
                    onClick={() => setOuverte(l)}
                    aria-label={`Changer le prix · ${l.nom}`}
                    className={`grid min-h-14 gap-1 rounded-2xl bg-surface p-3 text-left ${surligne === l.cleCatalogue ? 'ring-2 ring-accent' : ''}`}
                  >
                    <span className="text-base font-semibold text-ink">{l.nom}</span>
                    <span className="text-sm text-ink-2">{l.sousCategorie ? `${l.rayon} · ${l.sousCategorie}` : l.rayon}</span>
                    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <PrixLigne centimes={l.prixCentimes} ligne={l} />
                      {texteProchainPrix(l) !== null ? (
                        <span className="chiffres text-sm font-semibold text-accent">{texteProchainPrix(l)}</span>
                      ) : null}
                    </span>
                  </button>
                ))}
                {trouves.length > RESULTATS_MAX ? (
                  <p className="px-1 text-base text-ink-2">Précisez la recherche</p>
                ) : null}
              </>
            )}
          </div>
        </>
      )}

      {ouverte ? <FenetrePrixTarif ligne={ouverte} onFermer={() => setOuverte(null)} onFait={change} onAccesPerdu={onAccesPerdu} /> : null}

      {note ? (
        <div className="sans-impression fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 w-[min(calc(100%-1.5rem),28rem)] -translate-x-1/2 shadow-lg">
          <Alerte ton="ok">{note}</Alerte>
        </div>
      ) : null}
    </section>
  );
}

/** Fenêtre « Changer le prix » d'un produit du tarif : prix en cours, nouveau prix, prénom. */
function FenetrePrixTarif({
  ligne,
  onFermer,
  onFait,
  onAccesPerdu,
}: {
  ligne: LignePrixTarif;
  onFermer: () => void;
  onFait: (r: PrixChange) => void;
  onAccesPerdu: () => void;
}) {
  const [prix, setPrix] = useState('');
  const [par, setPar] = useState(usePrenomPreselectionne());
  const [pad, setPad] = useState(false);
  const [refus, setRefus] = useState<Echec | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);
  // Un refus disparaît dès que le prix ou le prénom est modifié : il ne reste jamais affiché à tort.
  const changerPrix = (texte: string) => {
    setPrix(texte);
    setRefus(null);
  };
  const changerPar = (texte: string) => {
    setPar(texte);
    setRefus(null);
  };

  const valider = async () => {
    if (enCours.current) return; // deux touchers = un seul envoi
    // Prénom vide : refusé ici, sans aller-retour, curseur dans le champ (la route refuse aussi).
    const sansPrenom = refusPrenomVide(par);
    if (sansPrenom) {
      setRefus(sansPrenom);
      return focaliserPrenom();
    }
    enCours.current = true;
    setOccupe(true);
    setRefus(null);
    const r = await changerPrixTarif({ cleCatalogue: ligne.cleCatalogue, prix, par });
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return onFait(r.donnees);
    if (accesPerdu(r.code)) return onAccesPerdu();
    setRefus(r);
  };

  const refusDe = (champs: string[], autres = false) => (
    <RefusAffiche
      refus={refus}
      champs={champs}
      autres={autres}
      libelleSurcharge={(e) => sortieSansCible(e, ['prix', 'prixCentimes', 'par'])}
      onCorriger={() => undefined}
      onAutre={(e) => {
        if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void valider();
        if (e.champ === 'prix' || e.champ === 'prixCentimes') return setPad(true);
        if (e.champ === 'par') return focaliserPrenom();
        onFermer();
      }}
    />
  );

  return (
    <Fenetre id="prix-tarif" titre={`Changer le prix · ${ligne.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div className="rounded-2xl bg-segment-fond p-4">
          <p className="text-sm text-ink-2">Prix actuel</p>
          <PrixLigne centimes={ligne.prixCentimes} ligne={ligne} grand />
          {texteProchainPrix(ligne) !== null ? <p className="chiffres text-base text-ink-2">{texteProchainPrix(ligne)}</p> : null}
        </div>
        <div>
          <ChampPrix
            id="champ-prix"
            libelle="Nouveau prix"
            suffixe={`€ ${libelleDuPrix(ligne)}`}
            valeur={prix}
            onChange={changerPrix}
            ouvert={pad}
            onOuvrir={setPad}
            enErreur={refus?.champ === 'prix' || refus?.champ === 'prixCentimes'}
          />
          {refusDe(['prix', 'prixCentimes'])}
          <p className="mt-2 text-base font-semibold text-ink">Le nouveau prix s’appliquera à partir de demain.</p>
        </div>
        <div>
          <ChampPar valeur={par} onChange={changerPar} enErreur={refus?.champ === 'par'} />
          {refusDe(['par'])}
        </div>
        {refusDe(['prix', 'prixCentimes', 'par'], true)}
        <div className="flex flex-wrap justify-end gap-2">
          <Bouton variante="discret" className="min-h-12" disabled={occupe} onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" className="min-h-14" disabled={occupe} onClick={() => void valider()}>
            {occupe ? 'Enregistrement…' : 'Changer le prix'}
          </Bouton>
        </div>
      </div>
    </Fenetre>
  );
}
