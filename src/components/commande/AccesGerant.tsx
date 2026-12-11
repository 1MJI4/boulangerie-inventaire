'use client';

// src/components/commande/AccesGerant.tsx
//
// Saisie du code gérant pour un déverrouillage (prix sous le plancher, ligne
// libre, remise sur le total). Le code est vérifié par
// POST /api/gestion (agent `securite`), qui ouvre l'accès gérant de CETTE
// tablette pour une courte durée ; la route des commandes revérifie cet accès
// avant d'accepter le moindre déverrouillage (jamais la tablette seule).
//
// Le nom saisi est une identité DÉCLARÉE (pas de compte individuel, décision
// du 15/10/2026), tracée avec l'heure du serveur.

import { useEffect, useRef, useState } from 'react';
import { useAppareilManager } from '@/components/AppareilManager';
import {
  affichageAccesGerant,
  interrogerPourAccord,
  prenomNettoye,
  signatureAccord,
  type EtatAppareilManager,
} from '@/lib/appareilManager';
import { Signalement } from '@/components/signalement';
import type { Echec } from '@/domaine/resultat';
import { echecReseau, lireReponse } from './modele';
import { sortieDe } from './sorties';

/** Réponse du serveur attendue au plus ce temps, puis le formulaire habituel (hors réseau). */
const ATTENTE_RECONNAISSANCE_MS = 3000;

const CHAMP =
  'min-h-12 w-full rounded-2xl border-2 border-transparent bg-segment-fond px-3 text-lg text-ink placeholder:text-ink-3';

export function AccesGerant({
  raison,
  onAccorde,
  onAnnuler,
  sansAnnuler = false,
}: {
  /** Ce qui est déverrouillé, dit à l'employé (« Prix sous le plancher : Layer Cake »). */
  raison: string;
  /** Accès ouvert : nom déclaré de la personne qui autorise. */
  onAccorde: (par: string) => void;
  onAnnuler: () => void;
  /**
   * true : pas de bouton « Annuler » ici — l'écran qui l'accueille porte déjà sa
   * propre sortie (fenêtre « Annuler la commande » : « Garder la commande »).
   */
  sansAnnuler?: boolean;
}) {
  const [nom, setNom] = useState('');
  const [code, setCode] = useState('');
  const [refus, setRefus] = useState<Echec | null>(null);
  const [envoi, setEnvoi] = useState(false);

  // Appareil manager sans code (11/12/2026) : sur l'iPhone ou le Mac du manager,
  // le serveur reconnaît déjà l'appareil, l'accord est donné sans rien demander.
  // Seulement sur une réponse FRAÎCHE du serveur, demandée à l'ouverture : un
  // « oui » gardé en mémoire peut être périmé (Manager fermé ailleurs, code changé).
  const { etat, prenom, definirPrenom, rafraichir } = useAppareilManager();
  // Décidé une fois, à l'ouverture : tablette de vendeur (« non »), aucun appel.
  const [interroger] = useState(() => interrogerPourAccord(etat));
  const [frais, setFrais] = useState<EtatAppareilManager | null>(null);
  const signature = frais === 'oui' ? signatureAccord(prenom) : '';
  const dejaAccorde = useRef(false);
  const [delaiPasse, setDelaiPasse] = useState(false);
  const affichage = affichageAccesGerant(interroger ? etat : 'non', frais, prenom, delaiPasse);
  // Appareil reconnu mais prénom effacé : on le redemande une fois, sans code.
  const prenomPropre = prenomNettoye(nom);

  // Un GET par ouverture de la fenêtre d'accord.
  useEffect(() => {
    if (!interroger) return;
    let actif = true;
    void rafraichir().then((reponse) => {
      if (actif) setFrais(reponse);
    });
    const minuterie = setTimeout(() => setDelaiPasse(true), ATTENTE_RECONNAISSANCE_MS);
    return () => {
      actif = false;
      clearTimeout(minuterie);
    };
  }, [interroger, rafraichir]);

  useEffect(() => {
    if (!signature || dejaAccorde.current) return;
    dejaAccorde.current = true;
    onAccorde(signature);
  }, [signature, onAccorde]);

  const valider = async () => {
    if (dejaAccorde.current) return;
    setEnvoi(true);
    setRefus(null);
    try {
      const r = await lireReponse<{ valide: boolean }>(
        await fetch('/api/gestion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        }),
      );
      if (!r.ok) {
        setRefus(r);
        setCode('');
        return;
      }
      // L'accord sans code a pu passer pendant l'envoi : un seul accord par ouverture.
      if (dejaAccorde.current) return;
      dejaAccorde.current = true;
      onAccorde(nom.trim() || 'Gérant');
    } catch {
      const e = echecReseau();
      if (!e.ok) setRefus(e);
    } finally {
      setEnvoi(false);
    }
  };

  const sortie = refus ? sortieDe(refus) : null;

  const boutonAnnuler = sansAnnuler ? null : (
    <button
      type="button"
      onClick={onAnnuler}
      className="min-h-12 rounded-2xl border border-transparent bg-segment-fond px-5 text-base text-ink-2"
    >
      Annuler
    </button>
  );

  // Une seule fois par ouverture : le prénom retenu ne relance pas un second accord.
  const autoriserPrenom = () => {
    if (!prenomPropre || dejaAccorde.current) return;
    dejaAccorde.current = true;
    definirPrenom(prenomPropre);
    onAccorde(signatureAccord(prenomPropre));
  };

  if (affichage === 'accord-direct') return null;
  if (affichage === 'verification') {
    return (
      <div className="rounded-2xl bg-accent-doux/40 p-4">
        <p className="text-base text-ink-2" role="status">
          Vérification…
        </p>
        {boutonAnnuler ? <div className="mt-3 flex flex-wrap gap-2">{boutonAnnuler}</div> : null}
      </div>
    );
  }
  if (affichage === 'prenom-seul') {
    return (
      <div className="rounded-2xl border-2 border-transparent bg-accent-doux/40 p-4" role="group" aria-label="Accord du manager">
        <p className="text-base font-semibold text-ink">Accord du manager</p>
        <p className="mb-1 text-sm text-ink-2">{raison}</p>
        <p className="mb-3 text-sm text-ink-2">Cet appareil est reconnu. Écrivez votre prénom une fois, il sera retenu.</p>
        <label className="block">
          <span className="mb-1 block text-sm text-ink-2">Qui autorise ?</span>
          <input
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && autoriserPrenom()}
            placeholder="Votre prénom"
            autoComplete="off"
            className={CHAMP}
          />
        </label>
        {prenomPropre ? null : <p className="mt-2 text-sm text-ink-2">Écrivez votre prénom.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!prenomPropre}
            onClick={autoriserPrenom}
            className="min-h-12 rounded-2xl bg-accent px-5 text-base font-semibold text-white disabled:opacity-60"
          >
            Autoriser
          </button>
          {boutonAnnuler}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-transparent bg-accent-doux/40 p-4" role="group" aria-label="Accord du manager">
      <p className="text-base font-semibold text-ink">Accord du manager</p>
      <p className="mb-3 text-sm text-ink-2">{raison}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm text-ink-2">Qui autorise ?</span>
          <input
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="Prénom du manager"
            autoComplete="off"
            className={CHAMP}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-ink-2">Code du manager</span>
          <input
            type="password"
            // Code gérant en chiffres (21/10/2026) : pavé numérique de la tablette.
            inputMode="numeric"
            pattern="[0-9]*"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void valider()}
            autoComplete="off"
            className={CHAMP}
          />
        </label>
      </div>
      {refus ? (
        <Signalement
          className="mt-3"
          signalement={refus}
          autreSortie={
            sortie?.libelle || sortie?.autre ? (
              <span className="inline-flex min-h-12 items-center rounded-2xl border border-transparent bg-segment-fond px-4 text-base text-ink">
                {sortie.libelle ?? sortie.autre}
              </span>
            ) : (
              <span className="inline-flex min-h-12 items-center text-base text-ink-2">Ressaisissez le code.</span>
            )
          }
        />
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={envoi || code === ''}
          onClick={() => void valider()}
          className="min-h-12 rounded-2xl bg-accent px-5 text-base font-semibold text-white disabled:opacity-60"
        >
          {envoi ? 'Vérification…' : 'Autoriser'}
        </button>
        {boutonAnnuler}
      </div>
    </div>
  );
}
