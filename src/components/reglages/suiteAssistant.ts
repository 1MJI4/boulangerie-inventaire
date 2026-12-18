// src/components/reglages/suiteAssistant.ts
//
// Suite donnée à une fiche de l'assistant du manager, depuis l'écran Réglages : on note
// l'issue de la demande (confirmée, confirmée corrigée, abandonnée) sans attendre, et on
// oublie la fiche une fois l'écriture faite. Une panne ici ne gêne JAMAIS l'écran : la
// modification de Réglages est déjà faite (ou abandonnée). Aucune donnée n'est envoyée,
// seulement l'identifiant de la demande et l'issue (route PATCH /api/assistant).

import { CLE_SESSION_ASSISTANT } from '@/components/assistant/etat';
import { CLE_PREREMPLISSAGE_REGLAGE, suiteReglage, type IssueReglage } from '@/components/assistant/preremplissageReglage';
import { CLE_SUGGESTIONS_REFUSEES, ajouterRefus } from '@/components/assistant/suggestionAjout';

export type { IssueReglage };

/**
 * `suggestion` : rang de la carte d'où vient le passage (null pour une fiche de réglage). Une suggestion n'écrit
 * aucune issue (la demande est celle d'un brouillon) : `suiteReglage` décide.
 */
export function noterIssueAssistant(demandeId: number, issue: IssueReglage, suggestion: number | null = null): void {
  if (suiteReglage(suggestion, issue).noter === null) {
    if (suggestion !== null) oublierPreremplissage();
    return;
  }
  fetch('/api/assistant', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: demandeId, issue }),
    keepalive: true,
  }).catch(() => {});
}

function oublierPreremplissage(): void {
  try {
    window.sessionStorage.removeItem(CLE_PREREMPLISSAGE_REGLAGE);
  } catch {
    /* rien à oublier */
  }
}

/** Changement fait : la fiche et la discussion de l'assistant ne restent pas dans la mémoire de session. */
export function oublierFicheAssistant(): void {
  try {
    window.sessionStorage.removeItem(CLE_PREREMPLISSAGE_REGLAGE);
    window.sessionStorage.removeItem(CLE_SESSION_ASSISTANT);
  } catch {
    /* rien à oublier */
  }
}

/** Écriture réussie venue de l'assistant : issue notée, fiche oubliée (suggestion : session gardée, carte masquée). */
export function reglageFait(demandeId: number, issue: 'confirmee' | 'confirmee_corrigee', suggestion: number | null = null): void {
  const suite = suiteReglage(suggestion, issue);
  if (suite.noter !== null) noterIssueAssistant(demandeId, suite.noter);
  if (suite.oublierSession) oublierFicheAssistant();
  else oublierPreremplissage();
  if (suite.masquer !== null) {
    try {
      window.sessionStorage.setItem(CLE_SUGGESTIONS_REFUSEES, JSON.stringify(ajouterRefus(window.sessionStorage.getItem(CLE_SUGGESTIONS_REFUSEES), demandeId, suite.masquer)));
    } catch {
      /* la carte réapparaît, sans mal */
    }
  }
}
