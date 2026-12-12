'use client';

// src/components/assistant/FicheBrouillonVue.tsx
//
// Fiche « Brouillon — à confirmer » de l'assistant du manager (12/12/2026). Tout
// ce qui est écrit vient des DONNÉES validées par le domaine (`FicheBrouillon`),
// jamais du texte de l'IA : libellés du catalogue à la lettre (LOI 5), prix du
// tarif, refus habituels (mêmes messages que le formulaire). Un refus n'empêche
// pas « Ouvrir le brouillon » : la sortie en un geste est dans le formulaire.
// Champs « proposés » (unité, gâteau ou non, qui le fait) et prix dicté : ils
// n'entrent dans le formulaire que si le manager touche « Confirmer ».
// Propriétaire : `design-ux`.

import { useState } from 'react';
import { Alerte, Bouton, Carte, LienBouton, Puce } from '@/components/ui';
import { formaterEuros } from '@/domaine/argent';
import { formaterHeure, lireHeure } from '@/domaine/reglement';
import { motDuChoix } from '@/domaine/gouts';
import type { FicheBrouillon, LigneFiche, OrigineChamp, PropositionBrouillon } from '@/domaine/assistant';
import type { Echec } from '@/domaine/resultat';
import { GOUTS_SUR_COMMANDE } from '@/catalogue/goutsSurCommande';
import { CHOIX_POSTE_LIBRE } from '@/catalogue/postesProduction';
import { cleConfirmation } from './preremplissage';
import { ChampPhrase } from './ChampPhrase';
import {
  BoutonChamp,
  ContenuNom,
  ContenuQuantite,
  ContenuRetrait,
  ContenuTelephone,
  FenetreChamp,
} from './ChampsFiche';
import type { ModificationFiche } from './modification';
import { useCalendrierFiche } from './useCalendrierFiche';

function heureEnClair(heure: string): string {
  const minutes = lireHeure(heure);
  return minutes === null ? heure : formaterHeure(minutes);
}

/** Le mot du choix de la ligne : « Viande » (burger), « Sorte » (beignet), sinon « Goût ». */
function motDesGouts(l: LigneFiche): string {
  const choix = l.produitId ? GOUTS_SUR_COMMANDE[l.produitId] : undefined;
  if (choix?.liste === 'propre') return motDuChoix(choix) === 'sorte' ? 'Sorte' : 'Viande';
  return l.gouts.length > 1 ? 'Goûts' : 'Goût';
}

function postesEnClair(postes: readonly string[]): string {
  return CHOIX_POSTE_LIBRE.filter((c) => postes.includes(c.valeur))
    .map((c) => c.libelle)
    .join(', ');
}

function Detail({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <p className="text-[15px] text-ink">
      <span className="text-ink-2">{libelle} : </span>
      {children}
    </p>
  );
}

/** Un champ « proposé » (ou le prix dicté, toujours à confirmer) et son bouton « Confirmer ». */
function ChampAConfirmer({
  libelle,
  valeur,
  origine,
  aConfirmer,
  confirme,
  onConfirmer,
}: {
  libelle: string;
  valeur: string;
  origine: OrigineChamp;
  /** Le prix dicté reste « à confirmer » même dit par le manager. */
  aConfirmer?: boolean;
  confirme: boolean;
  onConfirmer: () => void;
}) {
  if (origine === 'dit' && !aConfirmer) return <Detail libelle={libelle}>{valeur}</Detail>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl bg-attention-doux px-3 py-2">
      <p className="min-w-0 text-[15px] text-ink">
        <span className="text-ink-2">{libelle} : </span>
        {valeur} <span className="text-sm text-ink-2">— {aConfirmer ? 'à confirmer' : 'proposé'}</span>
      </p>
      <button
        type="button"
        aria-pressed={confirme}
        onClick={onConfirmer}
        className={`min-h-11 w-full rounded-xl px-3 text-[15px] font-semibold sm:w-auto ${
          confirme ? 'bg-ok-doux text-ok' : 'bg-surface text-accent'
        }`}
      >
        {confirme ? 'Confirmé' : 'Confirmer'}
      </button>
    </div>
  );
}

function LigneVue({
  ligne: l,
  index,
  confirmes,
  occupe,
  onConfirmer,
  onQuantite,
  onModifier,
}: {
  ligne: LigneFiche;
  index: number;
  confirmes: readonly string[];
  occupe: boolean;
  onConfirmer: (cle: string) => void;
  /** Ouvre la fenêtre de la quantité de cette ligne. */
  onQuantite: () => void;
  /** Applique une correction en un geste (« Passer à 20 ») ; rend le refus s'il ne peut pas l'être. */
  onModifier: (m: ModificationFiche) => Promise<Echec | null>;
}) {
  const [refusCorrection, setRefusCorrection] = useState<Echec | null>(null);
  const confirmation = (champ: 'gateau' | 'unite' | 'postes' | 'prix') => {
    const cle = cleConfirmation(index, champ);
    return { confirme: confirmes.includes(cle), onConfirmer: () => onConfirmer(cle) };
  };
  return (
    <li className="space-y-1.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-base font-semibold text-ink">
          {l.libelle}
          {l.type === 'libre' ? (
            <Puce ton="accent" className="ml-2 align-middle">
              Autre demande
            </Puce>
          ) : null}
        </p>
        <BoutonChamp
          libelle="Quantité"
          valeur={l.quantiteAffichee}
          vide="+ Quantité"
          onClick={onQuantite}
          disabled={occupe}
          className="chiffres shrink-0"
        />
      </div>
      {l.demande ? <p className="text-xs text-ink-2">demandé : « {l.demande} »</p> : null}
      {l.prixUnitaireCentimes !== null ? <Detail libelle="Prix du tarif">{formaterEuros(l.prixUnitaireCentimes)}</Detail> : null}
      {l.gouts.length > 0 ? <Detail libelle={motDesGouts(l)}>{l.gouts.join(' · ')}</Detail> : null}
      {l.formes ? <Detail libelle="Chiffres ou lettres">{l.formes}</Detail> : null}
      {l.ecriture ? <Detail libelle="Écriture">« {l.ecriture} »</Detail> : null}
      {l.note ? <Detail libelle="Note">{l.note}</Detail> : null}
      {l.decorations.length > 0 ? <Detail libelle="Décorations">{l.decorations.join(' · ')}</Detail> : null}
      {l.gateau ? (
        <ChampAConfirmer libelle="Gâteau" valeur={l.gateau.valeur ? 'oui' : 'non'} origine={l.gateau.origine} {...confirmation('gateau')} />
      ) : null}
      {l.unite ? <ChampAConfirmer libelle="Unité" valeur={l.unite.valeur} origine={l.unite.origine} {...confirmation('unite')} /> : null}
      {l.postes ? (
        <ChampAConfirmer libelle="Fait par" valeur={postesEnClair(l.postes.valeur)} origine={l.postes.origine} {...confirmation('postes')} />
      ) : null}
      {l.prixDicteCentimes !== null ? (
        <ChampAConfirmer
          libelle="Prix dicté"
          valeur={formaterEuros(l.prixDicteCentimes)}
          origine="dit"
          aConfirmer
          {...confirmation('prix')}
        />
      ) : null}
      {l.blocages.map((e, i) => (
        <div key={`${e.code}-${i}`} className="space-y-2">
          <Alerte>{e.message}</Alerte>
          {/* LOI 7 : un minimum refusé propose sa sortie en un geste, sur la fiche. */}
          {e.code === 'ERR_QUANTITE_MIN' && typeof e.valeurProposee === 'number' ? (
            <Bouton
              variante="principal"
              disabled={occupe}
              className="w-full sm:w-auto"
              onClick={async () => {
                const minimum = e.valeurProposee as number;
                setRefusCorrection(await onModifier({ champ: 'quantite', ligne: index, valeur: minimum }));
              }}
            >
              Passer à {e.valeurProposee as number}
            </Bouton>
          ) : null}
        </div>
      ))}
      {refusCorrection ? <Alerte>{refusCorrection.message}</Alerte> : null}
    </li>
  );
}

type Ouvert = { type: 'client' } | { type: 'telephone' } | { type: 'retrait' } | { type: 'quantite'; ligne: number };

export function FicheBrouillonVue({
  fiche,
  proposition,
  confirmes,
  occupe,
  onConfirmer,
  onModifier,
  verification,
  onProfilManager,
  onOuvrir,
  onCorriger,
  onEcarter,
}: {
  fiche: FicheBrouillon;
  /** La proposition dont la fiche est tirée : les quantités à corriger en partent. */
  proposition: PropositionBrouillon | null;
  confirmes: readonly string[];
  occupe: boolean;
  onConfirmer: (cle: string) => void;
  /**
   * Un champ rempli ou changé sur la fiche : l'écran la fait revérifier par le serveur (sans IA).
   * Rend null si elle l'a été, sinon le refus (réseau, serveur) à montrer à côté du champ.
   */
  onModifier: (m: ModificationFiche) => Promise<Echec | null>;
  /** Une revérification est en cours (une seule à la fois, pour toute la page) : tout est verrouillé. */
  verification: boolean;
  /** Sortie quand l'appareil n'est plus reconnu comme manager. */
  onProfilManager: () => void;
  /** Ouvre le formulaire prérempli ; rend le refus à montrer s'il ne peut pas l'être. */
  onOuvrir: () => Echec | null;
  onCorriger: (phrase: string) => void;
  onEcarter: () => void;
}) {
  const [correction, setCorrection] = useState(false);
  const [refusOuverture, setRefusOuverture] = useState<Echec | null>(null);
  const [ouvert, setOuvert] = useState<Ouvert | null>(null);
  const [enVerification, setEnVerification] = useState(false);
  const [refusChamp, setRefusChamp] = useState<Echec | null>(null);
  const [derniere, setDerniere] = useState<ModificationFiche | null>(null);
  const calendrier = useCalendrierFiche();
  const bloque = occupe || enVerification || verification;

  const ouvrir = (o: Ouvert) => {
    setRefusChamp(null);
    setDerniere(null);
    setOuvert(o);
    if (o.type === 'retrait' && !calendrier.cal) void calendrier.charger();
  };
  // Valeur validée : la fenêtre RESTE ouverte pendant la vérification ; elle se ferme si la fiche a été
  // revérifiée, et garde la valeur saisie avec le refus et « Réessayer » si le réseau ou le serveur a failli.
  const valider = async (m: ModificationFiche) => {
    if (enVerification) return;
    setDerniere(m);
    setRefusChamp(null);
    setEnVerification(true);
    const refus = await onModifier(m);
    setEnVerification(false);
    if (refus) setRefusChamp(refus);
    else setOuvert(null);
  };
  const fermer = () => {
    setOuvert(null);
    setRefusChamp(null);
  };
  const ligneOuverte = ouvert?.type === 'quantite' ? fiche.lignes[ouvert.ligne] : undefined;

  return (
    <Carte className="p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-ink">Brouillon — à confirmer</h2>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <BoutonChamp libelle="Nom du client" valeur={fiche.client} vide="+ Nom du client" onClick={() => ouvrir({ type: 'client' })} disabled={bloque} />
        <BoutonChamp libelle="Téléphone" valeur={fiche.telephone} vide="+ Téléphone" onClick={() => ouvrir({ type: 'telephone' })} disabled={bloque} />
        <BoutonChamp
          libelle="Retrait"
          valeur={fiche.dateEnToutesLettres}
          vide="+ Date de retrait"
          onClick={() => ouvrir({ type: 'retrait' })}
          disabled={bloque}
        />
        <BoutonChamp
          libelle="Heure"
          valeur={fiche.heureRetrait ? heureEnClair(fiche.heureRetrait) : null}
          vide="+ Heure"
          onClick={() => ouvrir({ type: 'retrait' })}
          disabled={bloque}
        />
      </div>
      {verification && !enVerification ? (
        <p role="status" className="mt-2 text-[15px] text-ink-2">
          Vérification…
        </p>
      ) : null}
      {fiche.dateDite ? <p className="mt-1 text-xs text-ink-2">vous avez écrit : {fiche.dateDite}</p> : null}
      {fiche.remarques ? <p className="mt-1 text-sm text-ink-2">Remarque : {fiche.remarques}</p> : null}

      {fiche.blocages.length > 0 ? (
        <div className="mt-3 space-y-2">
          {fiche.blocages.map((e, i) => (
            <Alerte key={`${e.code}-${i}`}>{e.message}</Alerte>
          ))}
        </div>
      ) : null}

      {fiche.lignes.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {fiche.lignes.map((l, i) => (
            <LigneVue
              key={i}
              ligne={l}
              index={i}
              confirmes={confirmes}
              occupe={bloque}
              onConfirmer={onConfirmer}
              onQuantite={() => ouvrir({ type: 'quantite', ligne: i })}
              onModifier={onModifier}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[15px] text-ink-2">Aucun produit pour l’instant.</p>
      )}

      {fiche.aCompleter.length > 0 ? (
        <p className="mt-3 rounded-xl bg-segment-fond px-3 py-2 text-[15px] text-ink">
          <span className="font-semibold">À compléter : </span>
          {fiche.aCompleter.join(', ')}.
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Bouton variante="principal" onClick={() => setRefusOuverture(onOuvrir())} disabled={bloque} className="w-full sm:w-auto">
          Ouvrir le brouillon
        </Bouton>
        <Bouton
          variante="secondaire"
          aria-expanded={correction}
          onClick={() => setCorrection((c) => !c)}
          disabled={bloque}
          className="w-full sm:w-auto"
        >
          Corriger par une phrase
        </Bouton>
        <Bouton variante="discret" onClick={onEcarter} disabled={bloque} className="w-full sm:ml-auto sm:w-auto">
          Écarter
        </Bouton>
      </div>
      {refusOuverture ? (
        <div className="mt-3 space-y-2">
          <Alerte>{refusOuverture.message}</Alerte>
          <LienBouton href="/brouillons/nouveau" variante="principal" className="w-full sm:w-auto">
            Ouvrir le formulaire
          </LienBouton>
        </div>
      ) : null}
      {correction ? (
        <ChampPhrase libelle="Ce qu’il faut changer" bouton="Envoyer la correction" occupe={bloque} focusAuDebut onEnvoyer={onCorriger} />
      ) : null}
      {ouvert ? (
        <FenetreChamp
          titre={
            ouvert.type === 'client'
              ? 'Nom du client'
              : ouvert.type === 'telephone'
                ? 'Téléphone du client'
                : ouvert.type === 'retrait'
                  ? 'Jour et heure de retrait'
                  : `Quantité — ${ligneOuverte?.libelle ?? ''}`
          }
          onFermer={fermer}
          refus={refusChamp}
          onReessayer={
            refusChamp && (proposition === null || refusChamp.code === 'ERR_ASSISTANT_RESERVE_MANAGER')
              ? null
              : () => derniere && void valider(derniere)
          }
          sortie={
            refusChamp?.code === 'ERR_ASSISTANT_RESERVE_MANAGER' ? (
              <Bouton variante="principal" onClick={onProfilManager} className="w-full sm:w-auto">
                Choisir le profil Manager
              </Bouton>
            ) : (
              <LienBouton href="/brouillons/nouveau" variante="principal" className="w-full sm:w-auto">
                Ouvrir le formulaire
              </LienBouton>
            )
          }
          occupe={enVerification}
        >
          {ouvert.type === 'client' ? <ContenuNom initial={fiche.client ?? ''} occupe={enVerification} onValider={valider} /> : null}
          {ouvert.type === 'telephone' ? <ContenuTelephone initial={fiche.telephone ?? ''} onValider={valider} /> : null}
          {ouvert.type === 'retrait' ? (
            <ContenuRetrait
              cal={calendrier.cal}
              refusCalendrier={calendrier.refus}
              onRecharger={() => void calendrier.charger()}
              dateInitiale={fiche.dateRetrait}
              heureInitiale={fiche.heureRetrait}
              occupe={enVerification}
              onValider={valider}
            />
          ) : null}
          {ouvert.type === 'quantite' && ligneOuverte ? (
            <ContenuQuantite
              ligne={ligneOuverte}
              index={ouvert.ligne}
              initiale={proposition?.lignes[ouvert.ligne]?.quantite ?? null}
              onValider={valider}
            />
          ) : null}
        </FenetreChamp>
      ) : null}
    </Carte>
  );
}
