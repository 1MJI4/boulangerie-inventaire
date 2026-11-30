'use client';

// src/components/reglages/FenetreGateau.tsx
//
// Fenêtre « + Gâteau » : nom, tailles standard à cocher (un prix par taille
// cochée), « Au-dessus, prix par personne ? » ; puis le récapitulatif obligatoire
// avec le prénom du manager ; puis « Enregistrer ». Les refus du serveur
// s'affichent ICI, à côté du champ nommé, et leur bouton corrige le formulaire.

import { useRef, useState } from 'react';
import { Bouton } from '@/components/ui';
import { PaveEntier } from '@/components/saisie';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, ecrireProduit, type ProduitAjouteVue } from './apiProduits';
import { ChampPar, ChampPrix, CHAMP_FENETRE, ChoixOuiNon, Fenetre, RefusAffiche, classeChoix } from './Fenetre';
import { Recap } from './FenetreProduitSimple';
import {
  appliquerProposition,
  basculerTaille,
  corpsGateau,
  fixerParPersonne,
  fixerPrixTaille,
  formulaireGateauVide,
  lignesRecapGateau,
  taillesOffertes,
  type FormGateau,
} from './formulaireAjout';

const ID = 'ajout-gateau';
const CHAMPS_SAISIE = ['nom', 'tailles', 'parts', 'parPersonne', 'minimum'];

export function FenetreGateau({
  taillesStandard,
  onFermer,
  onCree,
  onAccesPerdu,
  onDoublon,
}: {
  taillesStandard: number[];
  onFermer: () => void;
  onCree: (p: ProduitAjouteVue) => void;
  onAccesPerdu: () => void;
  /** « Voir ce produit » / « Le remettre en vente » : la liste s'en charge (ferme la fenêtre) ; rend un refus à montrer ici, sinon null. */
  onDoublon: (refus: Echec) => Promise<Echec | null>;
}) {
  const [f, setF] = useState<FormGateau>(formulaireGateauVide);
  const [etape, setEtape] = useState<'saisie' | 'recap'>('saisie');
  const [par, setPar] = useState('');
  /** Pavé ouvert : « taille-6 », « par » ou « minimum ». */
  const [pad, setPad] = useState<string | null>(null);
  const [refus, setRefus] = useState<Echec | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);

  const enregistrer = async () => {
    if (enCours.current) return; // deux touchers = une seule demande
    enCours.current = true;
    setOccupe(true);
    setRefus(null);
    const r = await ecrireProduit('POST', corpsGateau(f, par));
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return onCree(r.donnees);
    if (accesPerdu(r.code)) return onAccesPerdu();
    setRefus(r);
    if (r.champ !== undefined && r.champ !== 'par') setEtape('saisie');
  };

  const onCorriger = async (e: Echec, valeur: unknown) => {
    if (e.code === 'ERR_PRODUIT_DEJA_AU_TARIF') {
      const suite = await onDoublon(e);
      if (suite) setRefus(suite);
      return;
    }
    const corrige = appliquerProposition(f, e.code, valeur, taillesStandard);
    if (corrige) setF(corrige);
    setRefus(null);
  };
  const onAutre = (e: Echec) => {
    if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void enregistrer();
    if (e.champ === 'parPersonne') return setPad('par');
    if (e.champ === 'minimum') return setPad('minimum');
    if (e.champ === 'tailles') {
      const sansPrix = f.tailles.find((t) => t.prix.trim() === '' || !/\d/.test(t.prix));
      if (sansPrix) return setPad(`taille-${sansPrix.parts}`);
    }
    const cible = document.getElementById(`champ-${e.champ ?? 'nom'}`);
    cible?.focus();
    cible?.scrollIntoView({ block: 'center' });
  };
  const refusDe = (champs: string[], autres = false) => (
    <RefusAffiche refus={refus} champs={champs} autres={autres} onCorriger={onCorriger} onAutre={onAutre} />
  );
  const offertes = taillesOffertes(taillesStandard, f.parPersonne);
  const minimumLu = f.minimum.trim() === '' ? null : Number(f.minimum);

  return (
    <Fenetre id={ID} titre={etape === 'saisie' ? 'Nouveau gâteau' : 'Vérifiez avant d’enregistrer'} onFermer={onFermer} occupe={occupe}>
      {etape === 'saisie' ? (
        <div className="mt-3 grid gap-4">
          <div>
            <label htmlFor="champ-nom" className="mb-1 block text-sm text-ink-2">
              Nom du gâteau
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

          <div id="champ-tailles">
            <p className="mb-1 text-sm text-ink-2">Tailles vendues au comptoir (parts)</p>
            <div className="flex flex-wrap gap-1.5">
              {offertes.map((t) => {
                const cochee = f.tailles.some((x) => x.parts === t);
                return (
                  <button key={t} type="button" aria-pressed={cochee} onClick={() => setF(basculerTaille(f, t, taillesStandard))} className={`${classeChoix(cochee)} chiffres min-w-16`}>
                    {t}
                  </button>
                );
              })}
            </div>
            {f.parPersonne ? <p className="mt-1 text-sm text-ink-2">Avec un prix par personne, les grandes tailles ne se vendent pas à prix fixe.</p> : null}
            <div className="mt-3 grid gap-2">
              {f.tailles.map((t) => (
                <ChampPrix
                  key={t.parts}
                  id={`champ-taille-${t.parts}`}
                  libelle={`Prix des ${t.parts} parts`}
                  valeur={t.prix}
                  onChange={(prix) => setF(fixerPrixTaille(f, t.parts, prix))}
                  ouvert={pad === `taille-${t.parts}`}
                  onOuvrir={(o) => setPad(o ? `taille-${t.parts}` : null)}
                  enErreur={refus?.champ === 'tailles' && t.prix.trim() === ''}
                />
              ))}
            </div>
            {refusDe(['tailles', 'parts'])}
          </div>

          <div>
            <ChoixOuiNon
              libelle="Au-dessus, prix par personne ?"
              valeur={f.parPersonne}
              onChange={(oui) => {
                setF(fixerParPersonne(f, oui));
                setPad(null);
              }}
            />
            {f.parPersonne ? (
              <div className="mt-3 grid gap-2">
                <ChampPrix
                  id="champ-parPersonne"
                  libelle="Prix par personne"
                  valeur={f.prixPar}
                  onChange={(prixPar) => setF({ ...f, prixPar })}
                  ouvert={pad === 'par'}
                  onOuvrir={(o) => setPad(o ? 'par' : null)}
                  enErreur={refus?.champ === 'parPersonne'}
                />
                {refusDe(['parPersonne'])}
                <div>
                  <button
                    id="champ-minimum"
                    type="button"
                    aria-expanded={pad === 'minimum'}
                    onClick={() => setPad(pad === 'minimum' ? null : 'minimum')}
                    className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 text-left ${
                      refus?.champ === 'minimum' ? 'border-bloquant bg-surface' : pad === 'minimum' ? 'border-accent bg-surface' : 'border-transparent bg-segment-fond'
                    }`}
                  >
                    <span className="text-sm text-ink-2">Minimum de parts (facultatif)</span>
                    <span className="chiffres text-xl font-semibold text-ink">{f.minimum.trim() === '' ? 'Aucun' : `${f.minimum.trim()} parts`}</span>
                  </button>
                  {pad === 'minimum' ? (
                    <div className="mt-2 grid max-w-72 gap-1">
                      <PaveEntier
                        libelle="Minimum de parts"
                        contexte="commande"
                        libelleUnite="parts"
                        chiffresMax={3}
                        quantite={minimumLu}
                        onChange={(n) => setF({ ...f, minimum: n === null ? '' : String(n) })}
                        libelleValider="Valider"
                        onValider={() => setPad(null)}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setF({ ...f, minimum: '' });
                          setPad(null);
                        }}
                        className="min-h-12 text-sm text-ink-2 underline underline-offset-2"
                      >
                        Aucun minimum
                      </button>
                    </div>
                  ) : null}
                  {refusDe(['minimum'])}
                </div>
              </div>
            ) : null}
          </div>

          {refusDe([...CHAMPS_SAISIE, 'parts', 'par'], true)}
          <div className="flex flex-wrap justify-end gap-2">
            <Bouton variante="discret" onClick={onFermer}>
              Annuler
            </Bouton>
            <Bouton variante="principal" disabled={f.nom.trim() === ''} onClick={() => setEtape('recap')}>
              Voir le récapitulatif
            </Bouton>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-4">
          <Recap lignes={lignesRecapGateau(f)} />
          <div>
            <ChampPar valeur={par} onChange={setPar} enErreur={refus?.champ === 'par'} />
            {refusDe(['par'])}
          </div>
          {refusDe([...CHAMPS_SAISIE, 'parts', 'par'], true)}
          <div className="flex flex-wrap justify-end gap-2">
            <Bouton variante="discret" disabled={occupe} onClick={() => setEtape('saisie')}>
              Modifier
            </Bouton>
            <Bouton variante="principal" disabled={occupe} onClick={() => void enregistrer()}>
              {occupe ? 'Enregistrement…' : 'Enregistrer'}
            </Bouton>
          </div>
        </div>
      )}
    </Fenetre>
  );
}
