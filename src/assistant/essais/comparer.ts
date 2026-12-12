// src/assistant/essais/comparer.ts
//
// Jeu d'essai : compare la réponse de l'assistant à ce qu'on en attend.
// Propriétaire : agent `tests`. Ne compare jamais un texte d'interface :
// seulement des libellés du catalogue, des quantités, des dates et des codes.

import type { FicheAssistant, ReponseAssistant } from '../harnais.ts';
import type { Essai, LigneAttendue } from './types.ts';

export type Ecart = { essai: string; champ: string; attendu: string; recu: string };

/** Espaces comparables (la quantité affichée contient une espace insécable). */
function net(t: string): string {
  return t.replace(/\s+/g, ' ').trim();
}

const montrer = (v: unknown): string => (v === undefined ? '(non précisé)' : JSON.stringify(v));

/**
 * Genre d'une question, lu sur la forme des réponses proposées (jamais sur un
 * texte affiché) : « variante » propose de garder le produit du tarif avec une
 * note, « candidats » propose plusieurs produits du tarif, sinon « autre ».
 */
function genreQuestion(f: Extract<FicheAssistant, { type: 'question' }>): 'candidats' | 'variante' | 'autre' {
  if (f.choix.some((c) => c.consigne.startsWith('Prendre le produit du tarif'))) return 'variante';
  if (f.choix.length > 0 && f.choix.every((c) => c.consigne.includes('prendre le produit du tarif'))) return 'candidats';
  return 'autre';
}

function cleLigne(l: { libelle: string; libre?: true }): string {
  return `${l.libre ? 'libre' : 'produit'} « ${net(l.libelle)} »`;
}

/** [] = réussi. */
export function comparer(essai: Essai, reponse: ReponseAssistant): Ecart[] {
  const ecarts: Ecart[] = [];
  const a = essai.attendu;
  const ecart = (champ: string, attendu: unknown, recu: unknown) =>
    ecarts.push({ essai: essai.nom, champ, attendu: montrer(attendu), recu: montrer(recu) });

  if (!reponse.ok) {
    ecart('réponse', a.genre, `échec ${reponse.echec.code}`);
    return ecarts;
  }
  if (reponse.genre !== a.genre) ecart('genre', a.genre, reponse.genre);

  if (a.genre === 'brouillon') {
    const fiche = reponse.fiches.find((f) => f.type === 'brouillon');
    if (fiche?.type !== 'brouillon') {
      ecart('fiche', 'brouillon', reponse.fiches.map((f) => f.type));
      return ecarts;
    }
    const b = fiche.fiche;
    if (a.dateRetrait !== undefined && b.dateRetrait !== a.dateRetrait) ecart('dateRetrait', a.dateRetrait, b.dateRetrait);
    if (a.heureRetrait !== undefined && b.heureRetrait !== a.heureRetrait) ecart('heureRetrait', a.heureRetrait, b.heureRetrait);

    if (a.lignes !== undefined) {
      const restantes = [...b.lignes];
      for (const attendue of a.lignes as LigneAttendue[]) {
        const i = restantes.findIndex((l) => net(l.libelle) === net(attendue.libelle) && (l.type === 'libre') === (attendue.libre === true));
        if (i === -1) {
          ecart(cleLigne(attendue), 'présente', 'absente');
          continue;
        }
        const [l] = restantes.splice(i, 1);
        if (l.quantite !== attendue.quantite) ecart(`${cleLigne(attendue)} quantité`, attendue.quantite, l.quantite);
        if (attendue.gouts !== undefined && JSON.stringify(l.gouts) !== JSON.stringify(attendue.gouts)) {
          ecart(`${cleLigne(attendue)} goûts`, attendue.gouts, l.gouts);
        }
      }
      for (const l of restantes) ecart(cleLigne({ libelle: l.libelle, libre: l.type === 'libre' ? true : undefined }), 'absente', 'présente');
    }

    if (a.blocages !== undefined) {
      const recus = [...new Set([...b.blocages, ...b.lignes.flatMap((l) => l.blocages)].map((e) => e.code))].sort();
      const attendus = [...a.blocages].sort();
      if (JSON.stringify(recus) !== JSON.stringify(attendus)) ecart('blocages', attendus, recus);
    }
  }

  if (a.genre === 'question') {
    const fiche = reponse.fiches.find((f) => f.type === 'question');
    if (fiche?.type !== 'question') ecart('fiche', 'question', reponse.fiches.map((f) => f.type));
    else if (a.question !== undefined && genreQuestion(fiche) !== a.question) ecart('question', a.question, genreQuestion(fiche));
  }

  if (a.genre === 'hors_portee') {
    const fiche = reponse.fiches.find((f) => f.type === 'hors_portee');
    if (fiche?.type !== 'hors_portee') ecart('fiche', 'hors_portee', reponse.fiches.map((f) => f.type));
    else if (a.motif !== undefined && fiche.motif !== a.motif) ecart('motif', a.motif, fiche.motif);
  }

  return ecarts;
}
