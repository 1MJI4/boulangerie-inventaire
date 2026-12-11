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

/** Au-delà, la réponse du serveur est tenue pour inconnue. */
const DELAI_MAX_MS = 5000;

type ContexteAppareilManager = {
  etat: EtatAppareilManager;
  prenom: string;
  definirPrenom: (prenom: string) => void;
  retenuIci: boolean;
  marquerRetenu: (retenu: boolean) => void;
  /** Interroge le serveur, quel que soit l'état local, et renvoie la réponse fraîche. */
  rafraichir: () => Promise<EtatAppareilManager>;
};

const Contexte = createContext<ContexteAppareilManager>({
  etat: 'non',
  prenom: '',
  definirPrenom: () => {},
  retenuIci: false,
  marquerRetenu: () => {},
  rafraichir: async () => 'inconnu',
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

  // Seuls l'appareil du manager (ou celui qui l'a été) interroge le serveur.
  const concerne = profil === 'manager' || retenuIci;

  useEffect(() => {
    if (!concerne) return;
    const premier = setTimeout(() => void rafraichir(), 0);
    const auReveil = () => {
      if (document.visibilityState === 'visible') void rafraichir();
    };
    document.addEventListener('visibilitychange', auReveil);
    return () => {
      clearTimeout(premier);
      document.removeEventListener('visibilitychange', auReveil);
    };
  }, [concerne, rafraichir]);

  const etat: EtatAppareilManager = concerne ? etatServeur : 'non';

  const valeur = useMemo(
    () => ({ etat, prenom, definirPrenom, retenuIci, marquerRetenu, rafraichir }),
    [etat, prenom, definirPrenom, retenuIci, marquerRetenu, rafraichir]
  );

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}
