'use client';

// src/components/reglages/FenetreGateau.tsx
//
// Fenêtre « + Gâteau » : nom, tailles standard à cocher (un prix par taille
// cochée), « Au-dessus, prix par personne ? » ; puis le récapitulatif obligatoire
// avec le prénom du manager ; puis « Enregistrer ». Les refus du serveur
// s'affichent ICI, à côté du champ nommé, et leur bouton corrige le formulaire.

import { useRef, useState } from 'react';
import { usePrenomPreselectionne } from '@/components/AppareilManager';
import { Bouton } from '@/components/ui';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, ecrireProduit, type ProduitAjouteVue } from './apiProduits';
import { ChampMinimum, ChampPar, ChampPrix, CHAMP_FENETRE, ChoixOuiNon, Fenetre, PourquoiInactif, RefusAffiche, classeChoix, focaliserPrenom, type Doublon } from './Fenetre';
import { Recap } from './FenetreProduitSimple';
import {
  appliquerProposition,
  avisMinimumRetire,
  basculerTaille,
  corpsGateau,
  fixerParPersonne,
  fixerPrixTaille,
  formulaireGateauVide,
  lignesRecapGateau,
  manquantsGateau,
  minimumPropose,
  refusPrenomVide,
  taillesOffertes,
  TEXTE_PRIX_A_CONFIRMER,
  type FormGateau,
} from './formulaireAjout';

const ID = 'ajout-gateau';
const CHAMPS_SAISIE = ['nom', 'tailles', 'parts', 'parPersonne', 'minimum'];

export function FenetreGateau({
  taillesStandard,
  onFermer,
  onCree,
  onAccesPerdu,
  doublon,
  depart,
}: {
  taillesStandard: number[];
  onFermer: () => void;
  /** `f` : le formulaire tel qu'enregistré (l'écran compare à `depart` pour noter l'issue d'une fiche de l'assistant). */
  onCree: (p: ProduitAjouteVue, f: FormGateau) => void;
  onAccesPerdu: () => void;
  doublon: Doublon;
  /** Fiche de l'assistant : formulaire prérempli. Ses prix sont « à confirmer » ; rien n'est enregistré sans le prénom. */
  depart?: FormGateau;
}) {
  const [f, setF] = useState<FormGateau>(() => depart ?? formulaireGateauVide());
  const [etape, setEtape] = useState<'saisie' | 'recap'>('saisie');
  const [par, setPar] = useState(usePrenomPreselectionne());
  /** Pavé ouvert : « taille-6 », « par » ou « minimum ». */
  const [pad, setPad] = useState<string | null>(null);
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
    const r = await ecrireProduit('POST', corpsGateau(f, par));
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return onCree(r.donnees, f);
    if (accesPerdu(r.code)) return onAccesPerdu();
    setRefus(r);
    if (r.champ !== undefined && r.champ !== 'par') setEtape('saisie');
  };

  const onCorriger = async (e: Echec, valeur: unknown) => {
    if (e.code === 'ERR_PRODUIT_DEJA_AU_TARIF') {
      setEnRemise(true);
      setOccupe(true);
      const suite = await doublon.agir(e);
      setEnRemise(false);
      setOccupe(false);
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
  const refusDe = (champs: string[], autres = false) =>
    enRemise ? (
      autres ? <p className="text-base font-semibold text-ink-2">Un instant…</p> : null
    ) : (
    <RefusAffiche refus={refus} champs={champs} autres={autres} onCorriger={onCorriger} onAutre={onAutre} libelleSurcharge={doublon.libelle} />
  );
  const offertes = taillesOffertes(taillesStandard, f.parPersonne);
  const manquants = manquantsGateau(f);
  // Un prix de la fiche est « à confirmer » tant que le manager n'y a pas touché (taille ou prix par personne).
  const aPrixProposes =
    depart !== undefined &&
    (f.tailles.some((t) => depart.tailles.some((d) => d.parts === t.parts && d.prix !== '' && d.prix === t.prix)) || (depart.prixPar !== '' && f.prixPar === depart.prixPar));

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
            {aPrixProposes ? <p className="mt-2 text-base font-semibold text-ink">{TEXTE_PRIX_A_CONFIRMER}</p> : null}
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
                  {/* R-ajout 3 : un minimum seulement sans taille fixe (sinon les tailles ne se vendraient jamais). */}
                  {minimumPropose(f) ? (
                    <ChampMinimum
                      valeur={f.minimum}
                      onChange={(minimum) => setF({ ...f, minimum, minimumRetire: undefined })}
                      ouvert={pad === 'minimum'}
                      onOuvrir={(o) => setPad(o ? 'minimum' : null)}
                      enErreur={refus?.champ === 'minimum'}
                    />
                  ) : (
                    <p className="text-sm text-ink-2">Pas de minimum de parts : ce gâteau a des tailles fixes.</p>
                  )}
                  {avisMinimumRetire(f) ? <p className="mt-1 text-base font-semibold text-ink">{avisMinimumRetire(f)}</p> : null}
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
            <PourquoiInactif texte={f.nom.trim() === '' ? 'Écrivez d’abord le nom.' : null} />
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-4">
          <Recap lignes={lignesRecapGateau(f)} manquants={manquants} />
          {manquants.length === 0 ? (
            <div>
              <ChampPar valeur={par} onChange={setPar} enErreur={refus?.champ === 'par'} />
              {refusDe(['par'])}
            </div>
          ) : null}
          {refusDe([...CHAMPS_SAISIE, 'parts', 'par'], true)}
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
