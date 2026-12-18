'use client';

// src/components/reglages/FenetreProduitSimple.tsx
//
// Fenêtre « + Produit simple » : nom, rayon, prix, grille de départ ; puis le
// récapitulatif (obligatoire) avec le prénom du manager ; puis « Enregistrer ».
// Les refus du serveur s'affichent ICI, à côté du champ nommé, avec leur sortie.

import { useRef, useState } from 'react';
import { usePrenomPreselectionne } from '@/components/AppareilManager';
import { Bouton } from '@/components/ui';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, ecrireProduit, type ProduitAjouteVue } from './apiProduits';
import { ChampPar, ChampPrix, CHAMP_FENETRE, ChoixOuiNon, Fenetre, PourquoiInactif, RefusAffiche, classeChoix, focaliserPrenom, type Doublon } from './Fenetre';
import { TEXTE_PRIX_A_CONFIRMER, corpsSimple, formulaireSimpleVide, lignesRecapSimple, manquantsSimple, refusPrenomVide, type FormSimple } from './formulaireAjout';

const ID = 'ajout-simple';

export function FenetreProduitSimple({
  rayons,
  onFermer,
  onCree,
  onAccesPerdu,
  doublon,
  depart,
}: {
  rayons: string[];
  onFermer: () => void;
  /** `f` : le formulaire tel qu'enregistré (l'écran compare à `depart` pour noter l'issue d'une fiche de l'assistant). */
  onCree: (p: ProduitAjouteVue, f: FormSimple) => void;
  onAccesPerdu: () => void;
  doublon: Doublon;
  /** Fiche de l'assistant : formulaire prérempli. Son prix est « à confirmer » ; rien n'est enregistré sans le prénom. */
  depart?: FormSimple;
}) {
  const [f, setF] = useState<FormSimple>(() => depart ?? formulaireSimpleVide());
  const [etape, setEtape] = useState<'saisie' | 'recap'>('saisie');
  const [par, setPar] = useState(usePrenomPreselectionne());
  const [padPrix, setPadPrix] = useState(false);
  const [refus, setRefus] = useState<Echec | null>(null);
  const [occupe, setOccupe] = useState(false);
  /** « Le remettre en vente » en cours (écriture faite par la liste) : la fenêtre attend, rien ne se touche. */
  const [enRemise, setEnRemise] = useState(false);
  const enCours = useRef(false);

  const enregistrer = async () => {
    if (enCours.current) return; // deux touchers = une seule demande
    // Prénom vide : refusé ici, sans aller-retour, et le curseur revient dans le champ.
    const sansPrenom = refusPrenomVide(par);
    if (sansPrenom) {
      setRefus(sansPrenom);
      return focaliserPrenom();
    }
    enCours.current = true;
    setOccupe(true);
    setRefus(null);
    const r = await ecrireProduit('POST', corpsSimple(f, par));
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return onCree(r.donnees, f);
    if (accesPerdu(r.code)) return onAccesPerdu();
    setRefus(r);
    // Le champ fautif est sur la première étape, sauf le prénom.
    if (r.champ !== undefined && r.champ !== 'par') setEtape('saisie');
  };

  const onAutre = (e: Echec) => {
    if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void enregistrer();
    if (e.champ === 'prixCentimes' || e.champ === 'prix') return setPadPrix(true);
    document.getElementById(`champ-${e.champ ?? 'nom'}`)?.focus();
    document.getElementById(`champ-${e.champ ?? 'nom'}`)?.scrollIntoView({ block: 'center' });
  };
  const onCorriger = async (e: Echec) => {
    if (e.code !== 'ERR_PRODUIT_DEJA_AU_TARIF') return;
    setEnRemise(true);
    setOccupe(true);
    const suite = await doublon.agir(e);
    setEnRemise(false);
    setOccupe(false);
    if (suite) setRefus(suite);
  };
  const refusDe = (champs: string[], autres = false) =>
    enRemise ? (
      autres ? <p className="text-base font-semibold text-ink-2">Un instant…</p> : null
    ) : (
    <RefusAffiche refus={refus} champs={champs} autres={autres} onCorriger={onCorriger} onAutre={onAutre} libelleSurcharge={doublon.libelle} />
  );
  const CHAMPS_SAISIE = ['nom', 'rayon', 'prixCentimes', 'prix'];
  const manquants = manquantsSimple(f);

  return (
    <Fenetre id={ID} titre={etape === 'saisie' ? 'Nouveau produit simple' : 'Vérifiez avant d’enregistrer'} onFermer={onFermer} occupe={occupe}>
      {etape === 'saisie' ? (
        <div className="mt-3 grid gap-4">
          <div>
            <label htmlFor="champ-nom" className="mb-1 block text-sm text-ink-2">
              Nom du produit
            </label>
            <input
              id="champ-nom"
              value={f.nom}
              onChange={(e) => setF({ ...f, nom: e.target.value })}
              autoComplete="off"
              maxLength={80}
              className={`${CHAMP_FENETRE} ${refus?.champ === 'nom' ? 'border-bloquant' : ''}`}
            />
            {refusDe(['nom'])}
          </div>

          <div id="champ-rayon">
            <p className="mb-1 text-sm text-ink-2">Rayon</p>
            <div className="flex flex-wrap gap-1.5">
              {rayons.map((r) => (
                <button key={r} type="button" aria-pressed={f.rayon === r} onClick={() => setF({ ...f, rayon: r })} className={classeChoix(f.rayon === r)}>
                  {r}
                </button>
              ))}
            </div>
            {refusDe(['rayon'])}
          </div>

          <div>
            <ChampPrix
              id="champ-prix"
              libelle="Prix à la pièce"
              valeur={f.prix}
              onChange={(prix) => setF({ ...f, prix })}
              ouvert={padPrix}
              onOuvrir={setPadPrix}
              enErreur={refus?.champ === 'prixCentimes' || refus?.champ === 'prix'}
            />
            {depart !== undefined && depart.prix !== '' && f.prix === depart.prix ? (
              <p className="mt-2 text-base font-semibold text-ink">{TEXTE_PRIX_A_CONFIRMER}</p>
            ) : null}
            {refusDe(['prixCentimes', 'prix'])}
          </div>

          <ChoixOuiNon libelle="Montrer dans la grille de départ" valeur={f.enGrille} onChange={(enGrille) => setF({ ...f, enGrille })} />

          {refusDe([...CHAMPS_SAISIE, 'par'], true)}
          <div className="flex flex-wrap justify-end gap-2">
            <Bouton variante="discret" onClick={onFermer}>
              Annuler
            </Bouton>
            <Bouton variante="principal" disabled={f.nom.trim() === ''} onClick={() => setEtape('recap')}>
              Voir le récapitulatif
            </Bouton>
            <PourquoiInactif texte={f.nom.trim() === '' ? 'Écrivez d’abord le nom.' : null} />
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-4">
          <Recap lignes={lignesRecapSimple(f)} manquants={manquants} />
          {manquants.length === 0 ? (
            <div>
              <ChampPar valeur={par} onChange={setPar} enErreur={refus?.champ === 'par'} />
              {refusDe(['par'])}
            </div>
          ) : null}
          {refusDe(CHAMPS_SAISIE.concat('par'), true)}
          <div className="flex flex-wrap justify-end gap-2">
            <Bouton variante={manquants.length > 0 ? 'principal' : 'discret'} disabled={occupe} onClick={() => setEtape('saisie')}>
              {manquants.length > 0 ? 'Revenir au formulaire' : 'Modifier'}
            </Bouton>
            {manquants.length === 0 ? (
              <Bouton variante="principal" disabled={occupe} onClick={() => void enregistrer()}>
                {occupe ? 'Enregistrement…' : 'Enregistrer'}
              </Bouton>
            ) : null}
          </div>
        </div>
      )}
    </Fenetre>
  );
}

/** Ce qui va être enregistré, lisible à voix haute : première ligne en titre. */
export function Recap({ lignes, manquants = [] }: { lignes: string[]; manquants?: string[] }) {
  const [titre, ...reste] = lignes;
  return (
    <div className="rounded-2xl bg-segment-fond p-4">
      <p className="text-xl font-bold text-ink">{titre}</p>
      <ul className="mt-1 grid gap-0.5">
        {reste.map((l) => (
          <li key={l} className="chiffres text-lg text-ink">
            {l}
          </li>
        ))}
      </ul>
      {manquants.length > 0 ? (
        <p className="mt-2 text-base font-semibold text-bloquant">Il manque : {manquants.join(' · ').toLowerCase()}. Revenez au formulaire pour le remplir.</p>
      ) : null}
    </div>
  );
}
