// src/components/reglages/suiteAssistant.ts
//
// Suite donnée à une fiche de l'assistant du manager, depuis l'écran Réglages : on note
// l'issue de la demande (confirmée, confirmée corrigée, abandonnée) sans attendre, et on
// oublie la fiche une fois l'écriture faite. Une panne ici ne gêne JAMAIS l'écran : la
// modification de Réglages est déjà faite (ou abandonnée). Aucune donnée n'est envoyée,
// seulement l'identifiant de la demande et l'issue (route PATCH /api/assistant).

import { CLE_SESSION_ASSISTANT } from '@/components/assistant/etat';
import { CLE_PREREMPLISSAGE_REGLAGE } from '@/components/assistant/preremplissageReglage';

export type IssueReglage = 'confirmee' | 'confirmee_corrigee' | 'abandonnee';

export function noterIssueAssistant(demandeId: number, issue: IssueReglage): void {
  fetch('/api/assistant', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: demandeId, issue }),
    keepalive: true,
  }).catch(() => {});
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

/** Écriture réussie venue de l'assistant : issue notée, fiche oubliée. */
export function reglageFait(demandeId: number, issue: 'confirmee' | 'confirmee_corrigee'): void {
  noterIssueAssistant(demandeId, issue);
  oublierFicheAssistant();
}
