// src/assistant/fournisseur.ts
//
// Assistant du manager (12/12/2026, conception docs/superpowers/specs/
// 2026-12-11-assistant-manager-design.md §7.5) : LA seule porte vers une IA.
// Le harnais (`src/assistant/`) ne parle qu'à cette interface ; chaque
// fournisseur (premier : Claude) en est un adaptateur, seul à connaître son SDK.
// Propriétaire : agent `architecture`. Types seulement : ni réseau, ni SDK,
// ni React, ni Next, ni Prisma, ni `process.env`.

export type TypeImage = 'image/jpeg' | 'image/png' | 'image/webp';

export type ContenuUtilisateur =
  | { type: 'texte'; texte: string }
  | { type: 'image'; mediaType: TypeImage; donneesBase64: string };

/** Un appel d'outil demandé par l'IA. `entree` n'est jamais crue : elle est relue (`lireAppel`). */
export type AppelOutil = { id: string; nom: string; entree: unknown };

export type MessageIA =
  | { role: 'utilisateur'; contenu: ContenuUtilisateur[] }
  /** `opaque` : ce que l'adaptateur veut retrouver tel quel au tour suivant (blocs de réflexion…). Le harnais ne le lit pas. */
  | { role: 'assistant'; texte: string; appels: AppelOutil[]; opaque?: unknown }
  | { role: 'outils'; resultats: { appelId: string; contenu: string; erreur?: boolean }[] };

/** Outil offert à l'IA. `schema` : JSON Schema, `additionalProperties: false` à chaque niveau. */
export type OutilIA = { nom: string; description: string; schema: Record<string, unknown> };

/** Pourquoi l'IA s'est arrêtée : elle appelle des outils, a fini, a atteint sa limite, ou a refusé. */
export type FinReponse = 'outils' | 'fin' | 'limite' | 'refus';

/** Unités consommées (jetons d'entrée et de sortie), pour le suivi du coût. */
export type UnitesIA = { entree: number; sortie: number };

export type ReponseIA = { texte: string; appels: AppelOutil[]; fin: FinReponse; unites: UnitesIA; opaque?: unknown };

export type DemandeIA = { consignes: string; messages: MessageIA[]; outils: OutilIA[] };

export interface FournisseurIA {
  readonly nom: string;
  readonly modele: string;
  repondre(demande: DemandeIA): Promise<ReponseIA>;
}
