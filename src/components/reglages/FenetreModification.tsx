'use client';

// src/components/reglages/FenetreModification.tsx
//
// Les trois petites fenêtres de la liste « Ajoutés par le manager » : changer un
// prix, ajouter une taille à un gâteau, confirmer un retrait ou une remise en
// vente. Toutes par-dessus la page ; un refus s'affiche dans la fenêtre.

import { useRef, useState } from 'react';
import { Bouton } from '@/components/ui';
import { formaterEuros } from '@/domaine/argent';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, ecrireProduit, type ProduitAjouteVue } from './apiProduits';
import { ChampPar, ChampPrix, Fenetre, RefusAffiche, classeChoix } from './Fenetre';
import { taillesOffertes } from './formulaireAjout';

type Commun = {
  produit: ProduitAjouteVue;
  onFermer: () => void;
  onFait: (p: ProduitAjouteVue) => void;
  onAccesPerdu: () => void;
};

/** Envoi unique (deux touchers = une demande) ; le refus revient dans la fenêtre. */
function useEnvoi(onFait: (p: ProduitAjouteVue) => void, onAccesPerdu: () => void) {
  const [refus, setRefus] = useState<Echec | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);
  const envoyer = async (corps: Record<string, unknown>) => {
    if (enCours.current) return;
    enCours.current = true;
    setOccupe(true);
    setRefus(null);
    const r = await ecrireProduit('PATCH', corps);
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return onFait(r.donnees);
    if (accesPerdu(r.code)) return onAccesPerdu();
    setRefus(r);
  };
  return { refus, setRefus, occupe, envoyer };
}

/** Prix de la réponse, formaté (avec « / personne » si c’est un prix par personne) ; jamais recalculé. */
export function texteDuPrix(centimes: number, base: 'piece' | 'personne'): string {
  return `${formaterEuros(centimes)}${base === 'personne' ? ' / personne' : ''}`;
}

export function FenetrePrix({ produit, ligne, onFermer, onFait, onAccesPerdu }: Commun & { ligne: ProduitAjouteVue['prix'][number] }) {
  const [prix, setPrix] = useState('');
  const [par, setPar] = useState('');
  const [pad, setPad] = useState(false);
  const { refus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);
  const focaliser = (e: Echec) => {
    if (e.champ === 'prix' || e.champ === 'prixCentimes') return setPad(true);
    document.getElementById(`champ-${e.champ ?? 'par'}`)?.focus();
  };
  const refusDe = (champs: string[], autres = false) => (
    <RefusAffiche refus={refus} champs={champs} autres={autres} onCorriger={() => undefined} onAutre={(e) => (e.code === 'ERR_SERVEUR_INDISPONIBLE' ? void valider() : focaliser(e))} />
  );
  const valider = () => envoyer({ action: 'prix', cleCatalogue: ligne.cleCatalogue, prix, par });

  return (
    <Fenetre id="modif-prix" titre={`Changer le prix · ${produit.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div className="rounded-2xl bg-segment-fond p-4">
          <p className="text-sm text-ink-2">{ligne.libelle === 'Pièce' ? 'Prix actuel' : `Prix actuel · ${ligne.libelle}`}</p>
          <p className="chiffres text-2xl font-bold text-ink">{texteDuPrix(ligne.prixCentimes, ligne.base)}</p>
          {ligne.prochainPrixCentimes !== null ? (
            <p className="chiffres text-base text-ink-2">demain : {texteDuPrix(ligne.prochainPrixCentimes, ligne.base)}</p>
          ) : null}
        </div>
        <div>
          <ChampPrix id="champ-prix" libelle="Nouveau prix" valeur={prix} onChange={setPrix} ouvert={pad} onOuvrir={setPad} enErreur={refus?.champ === 'prix' || refus?.champ === 'prixCentimes'} />
          {refusDe(['prix', 'prixCentimes'])}
          <p className="mt-2 text-base font-semibold text-ink">Le nouveau prix s’appliquera à partir de demain.</p>
        </div>
        <div>
          <ChampPar valeur={par} onChange={setPar} enErreur={refus?.champ === 'par'} />
          {refusDe(['par'])}
        </div>
        {refusDe(['prix', 'prixCentimes', 'par'], true)}
        <div className="flex flex-wrap justify-end gap-2">
          <Bouton variante="discret" disabled={occupe} onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" disabled={occupe} onClick={() => void valider()}>
            {occupe ? 'Enregistrement…' : 'Enregistrer le prix'}
          </Bouton>
        </div>
      </div>
    </Fenetre>
  );
}

export function FenetreTaille({ produit, taillesStandard, onFermer, onFait, onAccesPerdu }: Commun & { taillesStandard: number[] }) {
  const [parts, setParts] = useState<number | null>(null);
  const [prix, setPrix] = useState('');
  const [par, setPar] = useState('');
  const [pad, setPad] = useState(false);
  const { refus, setRefus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);

  const existantes = produit.prix.flatMap((l) => (/^(\d+)P$/.test(l.libelle) ? [Number(l.libelle.slice(0, -1))] : []));
  const avecParPersonne = produit.prix.some((l) => l.base === 'personne');
  const proposees = taillesOffertes(taillesStandard, avecParPersonne).filter((t) => !existantes.includes(t));

  const valider = () => envoyer({ action: 'ajouterTaille', cle: produit.cle, parts: parts === null ? '' : parts, prix, par });
  const refusDe = (champs: string[], autres = false) => (
    <RefusAffiche
      refus={refus}
      champs={champs}
      autres={autres}
      onCorriger={(e, v) => {
        // « Passer à N parts » choisit N ; « Retirer la taille en double » décoche.
        setParts(e.code === 'ERR_TAILLE_AJOUT_NON_STANDARD' && typeof v === 'number' ? v : null);
        setRefus(null);
      }}
      onAutre={(e) => {
        if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void valider();
        if (e.champ === 'prix' || e.champ === 'prixCentimes') return setPad(true);
        document.getElementById(`champ-${e.champ ?? 'par'}`)?.focus();
      }}
    />
  );

  return (
    <Fenetre id="modif-taille" titre={`Ajouter une taille · ${produit.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div id="champ-tailles">
          <p className="mb-1 text-sm text-ink-2">Taille (parts)</p>
          {proposees.length === 0 ? (
            <p className="text-base text-ink-2">Toutes les tailles proposées existent déjà pour ce gâteau.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {proposees.map((t) => (
                <button key={t} type="button" aria-pressed={parts === t} onClick={() => setParts(parts === t ? null : t)} className={`${classeChoix(parts === t)} chiffres min-w-16`}>
                  {t}
                </button>
              ))}
            </div>
          )}
          {avecParPersonne ? <p className="mt-1 text-sm text-ink-2">Avec un prix par personne, les grandes tailles ne se vendent pas à prix fixe.</p> : null}
          {refusDe(['tailles', 'parts'])}
        </div>
        <div>
          <ChampPrix id="champ-prix" libelle={parts === null ? 'Prix de la taille' : `Prix des ${parts} parts`} valeur={prix} onChange={setPrix} ouvert={pad} onOuvrir={setPad} enErreur={refus?.champ === 'prix' || refus?.champ === 'prixCentimes'} />
          {refusDe(['prix', 'prixCentimes'])}
        </div>
        <div>
          <ChampPar valeur={par} onChange={setPar} enErreur={refus?.champ === 'par'} />
          {refusDe(['par'])}
        </div>
        {refusDe(['tailles', 'parts', 'prix', 'prixCentimes', 'par'], true)}
        <div className="flex flex-wrap justify-end gap-2">
          <Bouton variante="discret" disabled={occupe} onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" disabled={occupe || parts === null} onClick={() => void valider()}>
            {occupe ? 'Enregistrement…' : 'Ajouter la taille'}
          </Bouton>
        </div>
      </div>
    </Fenetre>
  );
}

/** Retirer ou remettre en vente : « Garder » est le choix par défaut, rien n'est effacé. */
export function FenetreConfirmer({ produit, retirer, onFermer, onFait, onAccesPerdu }: Commun & { retirer: boolean }) {
  const { refus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);
  const valider = () => envoyer({ action: retirer ? 'retirer' : 'remettre', cle: produit.cle, type: produit.type });
  return (
    <Fenetre id="modif-etat" titre={retirer ? `Retirer « ${produit.nom} » ?` : `Remettre « ${produit.nom} » en vente ?`} onFermer={onFermer} occupe={occupe}>
      <p className="mt-1 text-base text-ink-2">
        {retirer
          ? 'Il ne sera plus proposé à la commande. Rien n’est effacé : vous pourrez le remettre en vente.'
          : 'Il sera de nouveau proposé à la commande, avec son prix actuel.'}
      </p>
      <RefusAffiche refus={refus} champs={[]} autres onCorriger={() => undefined} onAutre={() => void valider()} className="mt-3" />
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Bouton variante="principal" autoFocus disabled={occupe} onClick={onFermer} className="min-h-12">
          {retirer ? 'Le garder' : 'Annuler'}
        </Bouton>
        <Bouton variante={retirer ? 'danger' : 'secondaire'} disabled={occupe} onClick={() => void valider()} className="min-h-12">
          {occupe ? 'Un instant…' : retirer ? 'Le retirer' : 'Le remettre en vente'}
        </Bouton>
      </div>
    </Fenetre>
  );
}
