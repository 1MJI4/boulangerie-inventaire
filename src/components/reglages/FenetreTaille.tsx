'use client';

// src/components/reglages/FenetreTaille.tsx
//
// Fenêtre « Rouvrir / Fermer cette taille » (R87) de l'écran « Tailles des gâteaux » :
// par-dessus la page (Fenetre.tsx), prix du tarif lu, prénom du manager (présélectionné
// sur un appareil manager reconnu), un seul bouton d'action. Les refus du serveur
// s'affichent ICI, avec leur sortie. Aucune règle : le serveur décide.

import { useRef, useState } from 'react';
import { usePrenomPreselectionne } from '@/components/AppareilManager';
import { Bouton } from '@/components/ui';
import { formaterEuros } from '@/domaine/argent';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, changerTailleGateau, type EtatTaille, type GateauReglableVue } from './apiProduits';
import { ChampPar, Fenetre, RefusAffiche, focaliserPrenom, sortieSansCible } from './Fenetre';
import { questionTaille, refusPrenomVide, texteSansPrixDuTarif } from './formulaireAjout';

export function FenetreTailleGateau({
  gateau,
  cle,
  onFermer,
  onFait,
  onAccesPerdu,
  onEtatChange,
}: {
  gateau: GateauReglableVue;
  cle: string;
  onFermer: () => void;
  onFait: (r: EtatTaille, libelle: string) => void;
  onAccesPerdu: () => void;
  /** Le serveur dit que la taille est déjà dans cet état : l'écran relit sa liste. */
  onEtatChange: () => void;
}) {
  const taille = gateau.tailles.find((t) => t.cle === cle);
  const [par, setPar] = useState(usePrenomPreselectionne());
  const [refus, setRefus] = useState<Echec | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);
  if (!taille) return null;
  // L'action change l'état affiché au moment de l'ouverture (la liste se relit après un refus « déjà »).
  const fermer = !taille.fermee;

  const changerPar = (texte: string) => {
    setPar(texte);
    setRefus(null);
  };

  const valider = async () => {
    if (enCours.current) return; // deux touchers = un seul envoi
    const sansPrenom = refusPrenomVide(par);
    if (sansPrenom) {
      setRefus(sansPrenom);
      return focaliserPrenom();
    }
    enCours.current = true;
    setOccupe(true);
    setRefus(null);
    const r = await changerTailleGateau({ cle: taille.cle, fermer, par });
    enCours.current = false;
    setOccupe(false);
    if (r.ok) return onFait(r.donnees, taille.libelle);
    if (accesPerdu(r.code)) return onAccesPerdu();
    if (r.code === 'ERR_TAILLE_DEJA_DANS_CET_ETAT') onEtatChange();
    setRefus(r);
  };

  const refusDe = (autres = false) => (
    <RefusAffiche
      refus={refus}
      champs={['par']}
      autres={autres}
      libelleSurcharge={(e) => (e.code === 'ERR_PRODUIT_INCONNU' ? undefined : sortieSansCible(e, ['par']))}
      onCorriger={() => onFermer()}
      onAutre={(e) => {
        if (e.code === 'ERR_SERVEUR_INDISPONIBLE') return void valider();
        if (e.champ === 'par') return focaliserPrenom();
        onFermer();
      }}
    />
  );

  return (
    <Fenetre id="taille-gateau" titre={taille.libelle} onFermer={onFermer} occupe={occupe}>
      <div className="mt-3 grid gap-4">
        <div className="rounded-2xl bg-segment-fond p-4">
          <p className="text-base font-semibold text-ink">{questionTaille(taille)}</p>
          {taille.prixCentimes !== null ? (
            <p className="mt-1 text-base text-ink-2">
              Prix du tarif : <span className="chiffres font-semibold text-ink">{formaterEuros(taille.prixCentimes)}</span>
            </p>
          ) : (
            <p className="mt-1 text-base text-ink-2">{texteSansPrixDuTarif(taille)}</p>
          )}
          <p className="mt-2 text-sm text-ink-2">Le changement vaut tout de suite. Les tablettes le prennent à la prochaine ouverture du formulaire de commande.</p>
        </div>
        <div>
          <ChampPar valeur={par} onChange={changerPar} enErreur={refus?.champ === 'par'} />
          {refusDe()}
        </div>
        {refusDe(true)}
        <div className="flex flex-wrap justify-end gap-2">
          <Bouton variante="discret" className="min-h-12" disabled={occupe} onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" className="min-h-14" disabled={occupe} onClick={() => void valider()}>
            {occupe ? 'Enregistrement…' : fermer ? 'Fermer' : 'Rouvrir'}
          </Bouton>
        </div>
      </div>
    </Fenetre>
  );
}
