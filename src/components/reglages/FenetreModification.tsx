'use client';

// src/components/reglages/FenetreModification.tsx
//
// Les fenêtres de gestion de la liste « Produits ajoutés par le manager » :
// changer un prix, ajouter une taille, ajouter un prix par personne, corriger un
// nom, retirer ou remettre un produit ou une taille. Toutes par-dessus la page ;
// un refus s'affiche dans la fenêtre avec sa sortie, jamais en haut de page.

import { useRef, useState } from 'react';
import { usePrenomPreselectionne } from '@/components/AppareilManager';
import { Bouton } from '@/components/ui';
import { formaterEuros } from '@/domaine/argent';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, ecrireProduit, type ProduitAjouteVue } from './apiProduits';
import { CHAMP_FENETRE, ChampMinimum, ChampPar, ChampPrix, Fenetre, PourquoiInactif, RefusAffiche, classeChoix, focaliserPrenom, sortieSansCible } from './Fenetre';
import {
  consigneTailleTropGrande,
  corpsAjouterTaille,
  corpsBasculerProduit,
  corpsBasculerTaille,
  corpsParPersonne,
  corpsPrix,
  corpsRenommer,
  derniereTailleActive,
  minimumProposeAuGateau,
  refusPrenomVide,
  taillesOffertes,
  TEXTE_NOM_A_CONFIRMER,
} from './formulaireAjout';

type Commun = {
  produit: ProduitAjouteVue;
  onFermer: () => void;
  /** `saisi` : la valeur écrite par le manager, seulement là où l'assistant a proposé une valeur (nom). */
  onFait: (p: ProduitAjouteVue, saisi?: string) => void;
  onAccesPerdu: () => void;
};

/** Envoi unique (deux touchers = une demande) ; le refus revient dans la fenêtre. */
function useEnvoi(onFait: (p: ProduitAjouteVue) => void, onAccesPerdu: () => void) {
  const [refus, setRefus] = useState<Echec | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);
  const envoyer = async (corps: Record<string, unknown>, apres: (p: ProduitAjouteVue) => void = onFait) => {
    if (enCours.current) return;
    // Prénom vide (corps qui écrit un prix) : refusé ici, sans aller-retour, curseur dans le champ.
    const sansPrenom = 'par' in corps && typeof corps.par === 'string' ? refusPrenomVide(corps.par) : null;
    if (sansPrenom) {
      setRefus(sansPrenom);
      return focaliserPrenom();
    }
    enCours.current = true;
    setOccupe(true);
    setRefus(null);
    const r = await ecrireProduit('PATCH', corps);
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return apres(r.donnees);
    if (accesPerdu(r.code)) return onAccesPerdu();
    setRefus(r);
  };
  return { refus, setRefus, occupe, envoyer };
}

/** Prix de la réponse, formaté (avec « / personne » si c’est un prix par personne) ; jamais recalculé. */
export function texteDuPrix(centimes: number, base: 'piece' | 'personne'): string {
  return `${formaterEuros(centimes)}${base === 'personne' ? ' / personne' : ''}`;
}

const focaliser = (champ: string | undefined) => {
  const cible = document.getElementById(`champ-${champ ?? 'par'}`);
  cible?.focus();
  cible?.scrollIntoView({ block: 'center' });
};

export function FenetrePrix({ produit, ligne, onFermer, onFait, onAccesPerdu }: Commun & { ligne: ProduitAjouteVue['prix'][number] }) {
  const [prix, setPrix] = useState('');
  const [par, setPar] = useState(usePrenomPreselectionne());
  const [pad, setPad] = useState(false);
  const { refus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);
  const valider = () => envoyer(corpsPrix(ligne.cleCatalogue, prix, par));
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
        if (e.champ === 'par') return focaliser('par');
        onFermer();
      }}
    />
  );

  return (
    <Fenetre id="modif-prix" titre={`Changer le prix · ${produit.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div className="rounded-2xl bg-segment-fond p-4">
          <p className="text-sm text-ink-2">{produit.type === 'simple' ? 'Prix actuel' : `Prix actuel · ${ligne.libelle}`}</p>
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
  const [par, setPar] = useState(usePrenomPreselectionne());
  const [pad, setPad] = useState(false);
  const { refus, setRefus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);

  // Tailles déjà au gâteau (retirées comprises : une taille retirée se remet, elle ne se recrée pas).
  const existantes = produit.prix.flatMap((l) => (l.parts === null ? [] : [l.parts]));
  const avecParPersonne = produit.prix.some((l) => l.base === 'personne');
  const proposees = taillesOffertes(taillesStandard, avecParPersonne).filter((t) => !existantes.includes(t));

  const valider = () => envoyer(corpsAjouterTaille(produit, parts, prix, par));
  const refusDe = (champs: string[], autres = false) => (
    <RefusAffiche
      refus={refus}
      champs={champs}
      autres={autres}
      // Gâteau vendu par personne avec un minimum : aucune taille ne s'ajoute ici, la sortie est de fermer.
      libelleSurcharge={(e) => (e.code === 'ERR_TAILLE_AVEC_MINIMUM' ? 'Fermer' : sortieSansCible(e, ['prix', 'prixCentimes', 'par', 'tailles', 'parts']))}
      onCorriger={(e, v) => {
        // « Passer à N parts » choisit N ; « Retirer la taille en double » décoche.
        setParts(e.code === 'ERR_TAILLE_AJOUT_NON_STANDARD' && typeof v === 'number' ? v : null);
        setRefus(null);
      }}
      onAutre={(e) => {
        if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void valider();
        if (e.code === 'ERR_TAILLE_AVEC_MINIMUM') return onFermer();
        if (e.champ === 'prix' || e.champ === 'prixCentimes') return setPad(true);
        if (e.champ === 'par' || e.champ === 'tailles' || e.champ === 'parts') return focaliser(e.champ);
        onFermer();
      }}
    />
  );

  return (
    <Fenetre id="modif-taille" titre={`Ajouter une taille · ${produit.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div id="champ-tailles">
          <p className="mb-1 text-sm text-ink-2">Taille (parts)</p>
          {proposees.length === 0 ? (
            <p className="text-base text-ink-2">Toutes les tailles proposées existent déjà pour ce gâteau. Une taille retirée se remet depuis la liste.</p>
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
          <PourquoiInactif texte={parts === null ? 'Choisissez une taille.' : null} />
        </div>
      </div>
    </Fenetre>
  );
}

/** « Ajouter un prix par personne » à un gâteau qui n'en a pas : prix, minimum facultatif, prénom. */
export function FenetreParPersonne({ produit, onFermer, onFait, onAccesPerdu, onRecharger }: Commun & { onRecharger: () => void }) {
  const [prix, setPrix] = useState('');
  const [minimum, setMinimum] = useState('');
  const [par, setPar] = useState(usePrenomPreselectionne());
  const [pad, setPad] = useState<'prix' | 'minimum' | null>(null);
  const { refus, setRefus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);
  // Tailles retirées depuis cette fenêtre : la vue du gâteau est périmée tant que la liste n'est pas relue.
  const [retirees, setRetirees] = useState<number[]>([]);
  const vue: ProduitAjouteVue = { ...produit, prix: produit.prix.map((l) => (l.parts !== null && retirees.includes(l.parts) ? { ...l, actif: false } : l)) };
  const CIBLES = ['prix', 'prixCentimes', 'parPersonne', 'minimum', 'par'];
  /** La taille trop grande est la dernière en vente : on ne propose pas de l'arrêter, le gâteau resterait sans taille. */
  const derniere = (e: Echec) => e.code === 'ERR_TAILLE_FIXE_TROP_GRANDE' && typeof e.valeurProposee === 'number' && derniereTailleActive(vue, e.valeurProposee);
  const valider = () => envoyer(corpsParPersonne(produit, prix, minimum, par));
  const CHAMPS_PRIX = ['prix', 'prixCentimes', 'parPersonne', 'tailles', 'parts'];
  const refusDe = (champs: string[], autres = false) => (
    <RefusAffiche
      refus={refus}
      champs={champs}
      autres={autres}
      libelleSurcharge={(e) => (derniere(e) ? 'Fermer' : sortieSansCible(e, CIBLES))}
      // « Retirer la taille de N parts » : la taille trop grande est retirée du gâteau, puis on reprend ici.
      onCorriger={(e, v) => {
        // « Retirer le minimum » : le minimum est vidé, on reprend ici.
        if (e.code === 'ERR_MINIMUM_AVEC_TAILLES_FIXES') {
          setMinimum('');
          return setRefus(null);
        }
        if (e.code !== 'ERR_TAILLE_FIXE_TROP_GRANDE' || typeof v !== 'number' || derniere(e)) return onFermer();
        void envoyer(corpsBasculerTaille(produit, v, true), () => {
          setRetirees((r) => [...r, v]);
          setRefus(null);
          onRecharger();
        });
      }}
      onAutre={(e) => {
        if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void valider();
        if (e.champ === 'minimum') return setPad('minimum');
        if (e.champ === 'prix' || e.champ === 'prixCentimes' || e.champ === 'parPersonne') return setPad('prix');
        if (e.champ === 'par') return focaliser('par');
        onFermer();
      }}
    />
  );

  return (
    <Fenetre id="modif-par-personne" titre={`Ajouter un prix par personne · ${produit.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <p className="text-base text-ink-2">Au-dessus des tailles fixes, ce gâteau se vendra au nombre de parts, à ce prix par personne.</p>
        <div>
          <ChampPrix
            id="champ-prix"
            libelle="Prix par personne"
            valeur={prix}
            onChange={setPrix}
            ouvert={pad === 'prix'}
            onOuvrir={(o) => setPad(o ? 'prix' : null)}
            enErreur={refus?.champ === 'prix' || refus?.champ === 'prixCentimes' || refus?.champ === 'parPersonne'}
          />
          {refusDe(CHAMPS_PRIX)}
          {/* Dernière taille trop grande : « Fermer » seul ne dirait pas quoi faire, on dit le détour. */}
          {refus && consigneTailleTropGrande(refus, vue) && <p className="mt-2 text-base font-semibold text-ink">{consigneTailleTropGrande(refus, vue)}</p>}
        </div>
        <div>
          {/* R-ajout 3 : un gâteau qui a des tailles fixes (même retirées) n'a pas de minimum de parts. */}
          {minimumProposeAuGateau(produit) ? (
            <ChampMinimum valeur={minimum} onChange={setMinimum} ouvert={pad === 'minimum'} onOuvrir={(o) => setPad(o ? 'minimum' : null)} enErreur={refus?.champ === 'minimum'} />
          ) : (
            <p className="text-sm text-ink-2">Pas de minimum de parts : ce gâteau a des tailles fixes.</p>
          )}
          {refusDe(['minimum'])}
        </div>
        <div>
          <ChampPar valeur={par} onChange={setPar} enErreur={refus?.champ === 'par'} />
          {refusDe(['par'])}
        </div>
        {refusDe([...CHAMPS_PRIX, 'minimum', 'par'], true)}
        <div className="flex flex-wrap justify-end gap-2">
          <Bouton variante="discret" disabled={occupe} onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" disabled={occupe} onClick={() => void valider()}>
            {occupe ? 'Enregistrement…' : 'Ajouter le prix par personne'}
          </Bouton>
        </div>
      </div>
    </Fenetre>
  );
}

/** « Corriger le nom » : le nom actuel est repris, la correction s'écrit par-dessus. */
export function FenetreNom({ produit, onFermer, onFait, onAccesPerdu, onRetirer, nomPropose }: Commun & { onRetirer: () => void; nomPropose?: string }) {
  const [nom, setNom] = useState(nomPropose ?? produit.nom);
  const { refus, occupe, envoyer } = useEnvoi((p) => onFait(p, nom), onAccesPerdu);
  const inchange = nom.trim() === produit.nom.trim();
  const valider = () => envoyer(corpsRenommer(produit, nom));
  return (
    <Fenetre id="modif-nom" titre={`Corriger le nom · ${produit.nom}`} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div>
          <label htmlFor="champ-nom" className="mb-1 block text-sm text-ink-2">
            Nouveau nom
          </label>
          <input
            id="champ-nom"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            autoComplete="off"
            maxLength={80}
            className={`${CHAMP_FENETRE} ${refus?.champ === 'nom' ? 'border-bloquant' : ''}`}
          />
          {nomPropose !== undefined && nom === nomPropose ? <p className="mt-2 text-base font-semibold text-ink">{TEXTE_NOM_A_CONFIRMER}</p> : null}
          <RefusAffiche
            refus={refus}
            champs={['nom']}
            onCorriger={() => undefined}
            // Ici « existe déjà » ne propose pas de voir ni de remettre : on change le nom.
            libelleSurcharge={(e) => (e.code === 'ERR_PRODUIT_DEJA_AU_TARIF' ? 'Changer le nom' : sortieSansCible(e, ['nom']))}
            onAutre={(e) => {
              if (e.code === 'ERR_PRODUIT_DEJA_COMMANDE') return onRetirer();
              if (e.champ === 'nom') return focaliser('nom');
              onFermer();
            }}
          />
        </div>
        <RefusAffiche
          refus={refus}
          champs={['nom']}
          autres
          libelleSurcharge={(e) => sortieSansCible(e, [])}
          onCorriger={() => undefined}
          onAutre={(e) => (e.code === 'ERR_SERVEUR_INDISPONIBLE' ? void valider() : onFermer())}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Bouton variante="discret" disabled={occupe} onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" disabled={occupe || inchange} onClick={() => void valider()}>
            {occupe ? 'Enregistrement…' : 'Enregistrer le nom'}
          </Bouton>
          <PourquoiInactif texte={inchange ? 'Écrivez le nouveau nom : il est identique pour l’instant.' : null} />
        </div>
      </div>
    </Fenetre>
  );
}

/**
 * Retirer ou remettre en vente un produit, ou une seule taille d'un gâteau.
 * « Le garder » est le choix par défaut ; rien n'est effacé.
 */
export function FenetreConfirmer({
  produit,
  retirer,
  taille,
  onFermer,
  onFait,
  onAccesPerdu,
  surDerniereTaille,
}: Commun & { retirer: boolean; taille?: number; surDerniereTaille?: () => void }) {
  const { refus, occupe, envoyer } = useEnvoi(onFait, onAccesPerdu);
  const valider = () =>
    envoyer(taille !== undefined ? corpsBasculerTaille(produit, taille, retirer) : corpsBasculerProduit(produit, retirer));
  const titre =
    taille !== undefined
      ? retirer ? `Retirer la taille de ${taille} parts ?` : `Remettre la taille de ${taille} parts ?`
      : retirer ? `Retirer « ${produit.nom} » ?` : `Remettre « ${produit.nom} » en vente ?`;
  const texte =
    taille !== undefined
      ? retirer
        ? `Les ${taille} parts de « ${produit.nom} » ne seront plus proposées à la commande. Rien n’est effacé : la taille se remet en vente depuis la liste.`
        : `Les ${taille} parts de « ${produit.nom} » seront de nouveau proposées à la commande, avec leur prix actuel.`
      : retirer
        ? 'Il ne sera plus proposé à la commande. Rien n’est effacé : vous pourrez le remettre en vente.'
        : 'Il sera de nouveau proposé à la commande, avec son prix actuel.';
  const garder = retirer ? (taille !== undefined ? 'La garder' : 'Le garder') : 'Annuler';
  const agir = retirer ? (taille !== undefined ? 'La retirer' : 'Le retirer') : taille !== undefined ? 'La remettre en vente' : 'Le remettre en vente';
  return (
    <Fenetre id="modif-etat" titre={titre} onFermer={onFermer} occupe={occupe}>
      <p className="mt-1 text-base text-ink-2">{texte}</p>
      <RefusAffiche
        refus={refus}
        champs={[]}
        autres
        className="mt-3"
        // Seuls « Réessayer » et « Retirer tout le gâteau » font quelque chose ici ; tout le reste se ferme.
        libelleSurcharge={(e) => (e.code === 'ERR_SERVEUR_INDISPONIBLE' || e.code === 'ERR_DERNIERE_TAILLE' ? undefined : 'Fermer')}
        onCorriger={() => onFermer()}
        onAutre={(e) => {
          if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void valider();
          if (e.code === 'ERR_DERNIERE_TAILLE' && surDerniereTaille) return surDerniereTaille();
          onFermer();
        }}
      />
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Bouton variante="principal" autoFocus disabled={occupe} onClick={onFermer} className="min-h-12">
          {garder}
        </Bouton>
        <Bouton variante={retirer ? 'danger' : 'secondaire'} disabled={occupe} onClick={() => void valider()} className="min-h-12">
          {occupe ? 'Un instant…' : agir}
        </Bouton>
      </div>
    </Fenetre>
  );
}
