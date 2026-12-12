// src/assistant/fournisseurs/index.ts
//
// Assistant du manager (12/12/2026) : choix du fournisseur d'IA et lecture de sa
// configuration. Propriétaires : `architecture` (fabrique), `securite` (clé).
// L'environnement entre PAR PARAMÈTRE (jamais `process.env` ici) : l'appelant
// côté serveur (`src/lib/serveur/`) le passe. Sans clé, l'assistant est absent.
// La clé n'est jamais journalisée ni mise dans un message.
import type { FournisseurIA } from '../fournisseur.ts';
import { MODELE_CLAUDE_PAR_DEFAUT, creerFournisseurClaude } from './claude.ts';

export const FOURNISSEURS = ['claude'] as const;
export type NomFournisseur = (typeof FOURNISSEURS)[number];
export type ConfigurationAssistant = { fournisseur: NomFournisseur; modele: string; cle: string };

const FOURNISSEUR_PAR_DEFAUT: NomFournisseur = 'claude';

function estFournisseur(nom: string): nom is NomFournisseur {
  return (FOURNISSEURS as readonly string[]).includes(nom);
}

/** Lit un environnement passé en paramètre (jamais `process.env` ici). null si la clé manque ou si le fournisseur est inconnu. */
export function lireConfigurationAssistant(env: Record<string, string | undefined>): ConfigurationAssistant | null {
  const cle = env.ANTHROPIC_API_KEY?.trim() ?? '';
  if (cle === '') return null;
  const fournisseur = env.ASSISTANT_FOURNISSEUR?.trim() || FOURNISSEUR_PAR_DEFAUT;
  if (!estFournisseur(fournisseur)) return null;
  const modele = env.ASSISTANT_MODELE?.trim() || MODELE_CLAUDE_PAR_DEFAUT;
  return { fournisseur, modele, cle };
}

export function creerFournisseur(config: ConfigurationAssistant): FournisseurIA {
  switch (config.fournisseur) {
    case 'claude':
      return creerFournisseurClaude({ cle: config.cle, modele: config.modele });
  }
}
