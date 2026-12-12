'use client';

// src/components/AppareilManager.tsx
//
// Appareil manager sans code (11/12/2026) : dit à l'écran si le serveur reconnaît
// cet appareil comme l'iPhone ou le Mac du manager (GET /api/gestion).
//
// Tablettes des vendeurs : aucun changement. Le serveur n'est interrogé que si
// le profil de l'appareil est « manager » ou si l'appareil a été retenu ici
// comme celui du manager ; sinon l'état vaut « non » tout de suite, sans appel.
// Règles : `src/lib/appareilManager.ts`.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useMemoireLocale } from '@/lib/memoireLocale';
import { etatApresReponse, type EtatAppareilManager } from '@/lib/appareilManager';
import { nomDeclare } from '@/lib/auth/identite';
import type { Profil } from '@/lib/profils';
import { oublierSessionAssistant } from '@/components/assistant/etat';

/** Au-delà, la réponse du serveur est tenue pour inconnue. */
const DELAI_MAX_MS = 5000;
/** Fermeture en quittant le profil Manager : au-delà, on n'attend plus (la requête continue). */
const DELAI_FERMETURE_MS = 2000;

type ContexteAppareilManager = {
  etat: EtatAppareilManager;
  prenom: string;
  definirPrenom: (prenom: string) => void;
  retenuIci: boolean;
  marquerRetenu: (retenu: boolean) => void;
  /** Interroge le serveur, quel que soit l'état local, et renvoie la réponse fraîche. */
  rafraichir: () => Promise<EtatAppareilManager>;
  /** Le POST du code vient de répondre : on retient l'état qui en découle. */
  noterEtat: (etat: EtatAppareilManager) => void;
  /** Le profil Manager a été quitté sans confirmation du serveur : code exigé pour y revenir. */
  fermetureARefaire: boolean;
  /** Referme l'accès gérant et l'appareil manager ; n'attend pas plus de 2 s. */
  fermerAppareilManager: () => Promise<void>;
  /** Code juste ressaisi : le serveur vient de poser l'état voulu, plus rien à refermer. */
  oublierFermeture: () => void;
};

const Contexte = createContext<ContexteAppareilManager>({
  etat: 'non',
  prenom: '',
  definirPrenom: () => {},
  retenuIci: false,
  marquerRetenu: () => {},
  rafraichir: async () => 'inconnu',
  noterEtat: () => {},
  fermetureARefaire: false,
  fermerAppareilManager: async () => {},
  oublierFermeture: () => {},
});

export const useAppareilManager = () => useContext(Contexte);

/**
 * Prénom à présélectionner (toujours modifiable d'un toucher) : celui du manager,
 * seulement sur son appareil reconnu. Ailleurs '' : sur une tablette partagée, un
 * prénom n'est jamais présélectionné (décision du propriétaire, 14/11/2026).
 */
export function usePrenomPreselectionne(): string {
  const { etat, prenom } = useAppareilManager();
  return etat === 'oui' ? nomDeclare(prenom) : '';
}

export function FournisseurAppareilManager({
  profil,
  children,
}: {
  profil: Profil | null;
  children: React.ReactNode;
}) {
  const [prenom, definirPrenom] = useMemoireLocale<string>('boulangerie:prenom-manager', '');
  const [retenuIci, marquerRetenu] = useMemoireLocale<boolean>('boulangerie:appareil-manager', false);
  const [etatServeur, setEtatServeur] = useState<EtatAppareilManager>('inconnu');
  // Deux réponses peuvent se croiser (retour au premier plan + toucher) : seule la dernière compte.
  const derniere = useRef(0);

  const rafraichir = useCallback(async (): Promise<EtatAppareilManager> => {
    const numero = ++derniere.current;
    let frais: EtatAppareilManager = 'inconnu';
    // Réseau faible : on n'attend pas plus de quelques secondes (le code sera demandé).
    const abandon = new AbortController();
    const minuterie = setTimeout(() => abandon.abort(), DELAI_MAX_MS);
    try {
      const reponse = await fetch('/api/gestion', { cache: 'no-store', signal: abandon.signal });
      if (reponse.ok) {
        const donnees = (await reponse.json()) as { appareilManager?: unknown };
        frais = donnees.appareilManager === true ? 'oui' : 'non';
      }
    } catch {
      /* hors réseau ou trop lent : on ne sait pas */
    } finally {
      clearTimeout(minuterie);
    }
    if (numero === derniere.current) setEtatServeur((avant) => etatApresReponse(avant, frais));
    return frais;
  }, []);

  const noterEtat = useCallback((suivant: EtatAppareilManager) => {
    // Une réponse GET plus ancienne, encore en route, ne doit pas l'écraser.
    derniere.current++;
    setEtatServeur(suivant);
  }, []);

  // Fermeture à refaire : tant qu'aucune réponse 2xx du DELETE n'a été vue, le
  // cookie manager a pu survivre (wifi faible). Retenu par l'appareil, retenté
  // au chargement, au retour du réseau et au retour au premier plan.
  const [fermetureARefaire, marquerFermetureARefaire, fermeturePrete] = useMemoireLocale<boolean>(
    'boulangerie:fermeture-manager-a-refaire',
    false
  );

  const envoyerFermeture = useCallback(async () => {
    try {
      // Pas d'abandon : la requête va au bout même si l'écran n'attend plus.
      const reponse = await fetch('/api/gestion', { method: 'DELETE', keepalive: true, cache: 'no-store' });
      if (reponse.ok) marquerFermetureARefaire(false);
    } catch {
      /* hors réseau : retentée plus tard */
    }
  }, [marquerFermetureARefaire]);

  const fermerAppareilManager = useCallback(async () => {
    marquerFermetureARefaire(true);
    marquerRetenu(false);
    noterEtat('non');
    // Profil Manager quitté : la discussion collée dans l'assistant ne reste pas en mémoire de session.
    oublierSessionAssistant();
    // On attend la fermeture 2 s au plus, sans l'annuler : le geste n'est jamais bloqué.
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const delai = new Promise<void>((resoudre) => {
      minuterie = setTimeout(resoudre, DELAI_FERMETURE_MS);
    });
    await Promise.race([envoyerFermeture(), delai]);
    clearTimeout(minuterie);
  }, [marquerFermetureARefaire, marquerRetenu, noterEtat, envoyerFermeture]);

  const oublierFermeture = useCallback(() => marquerFermetureARefaire(false), [marquerFermetureARefaire]);

  const refermerEnAttente = fermeturePrete && fermetureARefaire;

  useEffect(() => {
    if (!refermerEnAttente) return;
    const premier = setTimeout(() => void envoyerFermeture(), 0);
    const auRetourReseau = () => void envoyerFermeture();
    const auReveil = () => {
      if (document.visibilityState === 'visible') void envoyerFermeture();
    };
    window.addEventListener('online', auRetourReseau);
    document.addEventListener('visibilitychange', auReveil);
    return () => {
      clearTimeout(premier);
      window.removeEventListener('online', auRetourReseau);
      document.removeEventListener('visibilitychange', auReveil);
    };
  }, [refermerEnAttente, envoyerFermeture]);

  // Seuls l'appareil du manager (ou celui qui l'a été) interroge le serveur.
  const concerne = profil === 'manager' || retenuIci;

  useEffect(() => {
    if (!concerne) return;
    const premier = setTimeout(() => void rafraichir(), 0);
    const auReveil = () => {
      if (document.visibilityState === 'visible') void rafraichir();
    };
    // Un GET raté laisse « inconnu » : le retour du réseau relance la question.
    const auRetourReseau = () => void rafraichir();
    document.addEventListener('visibilitychange', auReveil);
    window.addEventListener('online', auRetourReseau);
    return () => {
      clearTimeout(premier);
      document.removeEventListener('visibilitychange', auReveil);
      window.removeEventListener('online', auRetourReseau);
    };
  }, [concerne, rafraichir]);

  const etat: EtatAppareilManager = concerne ? etatServeur : 'non';

  // Appareil qui n'est (plus) reconnu comme celui du manager : même oubli.
  useEffect(() => {
    if (concerne && etatServeur === 'non') oublierSessionAssistant();
  }, [concerne, etatServeur]);

  const valeur = useMemo(
    () => ({
      etat,
      prenom,
      definirPrenom,
      retenuIci,
      marquerRetenu,
      rafraichir,
      noterEtat,
      fermetureARefaire,
      fermerAppareilManager,
      oublierFermeture,
    }),
    [
      etat,
      prenom,
      definirPrenom,
      retenuIci,
      marquerRetenu,
      rafraichir,
      noterEtat,
      fermetureARefaire,
      fermerAppareilManager,
      oublierFermeture,
    ]
  );

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}
