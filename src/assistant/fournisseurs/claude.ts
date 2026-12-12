// src/assistant/fournisseurs/claude.ts
//
// Assistant du manager (12/12/2026) : premier adaptateur derrière `FournisseurIA`.
// Seul fichier à connaître le SDK `@anthropic-ai/sdk` (1.20.0). Propriétaire :
// agent `architecture`. La clé n'entre que par `options.cle` (lue de
// l'environnement par `lireConfigurationAssistant`, `./index.ts`) : elle reste
// dans le client, n'est ni exposée par le fournisseur, ni journalisée.
//
// Aucune erreur du SDK n'est rattrapée ici : le harnais transforme toute
// exception en `ERR_ASSISTANT_INDISPONIBLE`.
//
// Outils envoyés SANS `strict` (voir `parametres`).
//
// Modèle `claude-opus-5-5` (référence de l'API lue le 12/12/2026) : réflexion
// toujours active, donc ni `thinking`, ni `temperature`/`top_p`, ni
// `tool_choice` forcé ; le contenu rendu (réflexion comprise) se rejoue TEL QUEL
// au tour suivant (`opaque`).
import Anthropic from '@anthropic-ai/sdk';

import type { AppelOutil, DemandeIA, FinReponse, FournisseurIA, MessageIA, ReponseIA } from '../fournisseur.ts';

export const MODELE_CLAUDE_PAR_DEFAUT = 'claude-opus-5-5';

/** Ce que l'adaptateur utilise du client du SDK (un client factice le remplace dans les tests). */
export type ClientClaude = {
  beta: {
    messages: {
      create(params: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Anthropic.Beta.BetaMessage>;
    };
  };
};

/** Plafond de jetons de sortie d'un tour (réflexion comprise). */
const JETONS_SORTIE_MAX = 16000;
/** Une seule nouvelle tentative du SDK : le manager attend devant l'écran. */
const NOUVELLES_TENTATIVES = 1;
/** Délai d'un appel, en millisecondes. */
const DELAI_APPEL_MS = 60_000;
/** Repli côté API si le modèle décline : `fallbacks: 'default'` exige cette version. */
const BETA_REPLI = 'server-side-fallback-2026-07-01';

/** Conversion pure des messages du harnais vers ceux de l'API. */
export function versMessagesClaude(messages: readonly MessageIA[]): Anthropic.Beta.BetaMessageParam[] {
  return messages.map((m): Anthropic.Beta.BetaMessageParam => {
    switch (m.role) {
      case 'utilisateur': {
        // Images d'abord, puis le texte (recommandation de l'API pour la vision).
        const images: Anthropic.Beta.BetaImageBlockParam[] = [];
        const textes: Anthropic.Beta.BetaTextBlockParam[] = [];
        for (const c of m.contenu) {
          if (c.type === 'image') {
            images.push({ type: 'image', source: { type: 'base64', media_type: c.mediaType, data: c.donneesBase64 } });
          } else if (c.texte !== '') {
            textes.push({ type: 'text', text: c.texte });
          }
        }
        return { role: 'user', content: [...images, ...textes] };
      }
      case 'assistant': {
        // Le contenu rendu par l'API est rejoué tel quel (blocs de réflexion signés…).
        if (Array.isArray(m.opaque)) {
          return { role: 'assistant', content: m.opaque as Anthropic.Beta.BetaContentBlockParam[] };
        }
        const content: Anthropic.Beta.BetaContentBlockParam[] = [];
        if (m.texte !== '') content.push({ type: 'text', text: m.texte });
        for (const a of m.appels) content.push({ type: 'tool_use', id: a.id, name: a.nom, input: a.entree });
        return { role: 'assistant', content };
      }
      case 'outils':
        // Tous les résultats d'un tour dans UN seul message `user`.
        return {
          role: 'user',
          content: m.resultats.map(
            (r): Anthropic.Beta.BetaToolResultBlockParam => ({
              type: 'tool_result',
              tool_use_id: r.appelId,
              content: r.contenu,
              ...(r.erreur ? { is_error: true } : {}),
            }),
          ),
        };
    }
  });
}

function finDepuis(raison: Anthropic.Beta.BetaMessage['stop_reason']): FinReponse {
  switch (raison) {
    case 'tool_use':
      return 'outils';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      // Réponse coupée : une entrée d'outil tronquée ne passe jamais pour une fin valable.
      return 'limite';
    case 'refusal':
      return 'refus';
    default:
      return 'fin';
  }
}

/** Conversion pure de la réponse de l'API vers celle du harnais. */
export function depuisReponseClaude(reponse: Anthropic.Beta.BetaMessage): ReponseIA {
  const textes: string[] = [];
  const appels: AppelOutil[] = [];
  for (const bloc of reponse.content) {
    if (bloc.type === 'text') textes.push(bloc.text);
    else if (bloc.type === 'tool_use') appels.push({ id: bloc.id, nom: bloc.name, entree: bloc.input });
  }
  const u = reponse.usage;
  return {
    texte: textes.join('\n'),
    appels,
    fin: finDepuis(reponse.stop_reason),
    unites: {
      entree: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      sortie: u.output_tokens,
    },
    opaque: reponse.content,
  };
}

function parametres(modele: string, demande: DemandeIA): Anthropic.Beta.MessageCreateParamsNonStreaming {
  return {
    model: modele,
    max_tokens: JETONS_SORTIE_MAX,
    betas: [BETA_REPLI],
    fallbacks: 'default',
    output_config: { effort: 'medium' },
    system: [{ type: 'text', text: demande.consignes, cache_control: { type: 'ephemeral' } }],
    // Pas de `strict` : l'API le refuse (400) au-delà de 16 paramètres à types
    // multiples (« anyOf », types en tableau) sur l'ensemble des outils, et nos
    // quatre schémas en portent davantage (essai réel du 12/12/2026). La garantie
    // reste notre relecture (`lireAppel` / `lireProposition`) : un appel invalide
    // revient à l'IA comme résultat en erreur, dans la boucle bornée du harnais.
    tools: demande.outils.map((o) => ({
      name: o.nom,
      description: o.description,
      input_schema: o.schema as Anthropic.Beta.BetaTool.InputSchema,
    })),
    messages: versMessagesClaude(demande.messages),
  };
}

export function creerFournisseurClaude(options: { cle: string; modele?: string; client?: ClientClaude }): FournisseurIA {
  const modele = options.modele ?? MODELE_CLAUDE_PAR_DEFAUT;
  // La clé reste enfermée dans le client : le fournisseur rendu ne la porte pas.
  const client: ClientClaude =
    options.client ?? new Anthropic({ apiKey: options.cle, maxRetries: NOUVELLES_TENTATIVES, timeout: DELAI_APPEL_MS });
  return {
    nom: 'claude',
    modele,
    async repondre(demande: DemandeIA): Promise<ReponseIA> {
      return depuisReponseClaude(await client.beta.messages.create(parametres(modele, demande)));
    },
  };
}
