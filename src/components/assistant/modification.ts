// src/components/assistant/modification.ts
//
// Ce que le manager change directement sur la fiche « Brouillon » de l'assistant
// (nom, téléphone, jour et heure de retrait, quantité d'une ligne) : fonctions
// pures qui rendent la proposition modifiée. Aucune règle ici : la proposition
// modifiée repart au serveur (mode contrôle de POST /api/assistant), qui la
// relit et la rejuge par le domaine, sans appeler l'IA. Aucun prix : ceux de la
// fiche viennent du tarif et ne se saisissent jamais.
// Propriétaire : `design-ux`. Testé par `node --test`.

import type { LigneProposee, PropositionBrouillon } from '../../domaine/assistant.ts';

export type ModificationFiche =
  | { champ: 'client'; valeur: string }
  | { champ: 'telephone'; valeur: string }
  /** Jour et heure choisis ensemble ; `heure` null = « sans heure ». */
  | { champ: 'retrait'; date: string; heure: string | null }
  | { champ: 'quantite'; ligne: number; valeur: number };

/** Texte nettoyé ; vide → null (le champ redevient « à compléter »). */
function texteOuNull(v: string): string | null {
  const t = v.trim();
  return t === '' ? null : t;
}

/** La proposition avec le changement appliqué ; une ligne qui n'existe pas ne change rien. */
export function appliquerModification(p: PropositionBrouillon, m: ModificationFiche): PropositionBrouillon {
  switch (m.champ) {
    case 'client':
      return { ...p, client: texteOuNull(m.valeur) };
    case 'telephone':
      return { ...p, telephone: texteOuNull(m.valeur) };
    case 'retrait':
      return {
        ...p,
        dateRetrait: m.date,
        // Les mots de la date (« samedi ») ne décrivent plus une date choisie à la main.
        dateDite: m.date === p.dateRetrait ? p.dateDite : null,
        heureRetrait: m.heure === null || m.heure === '' ? null : m.heure,
      };
    case 'quantite': {
      if (!p.lignes[m.ligne]) return p;
      return { ...p, lignes: p.lignes.map((l, i): LigneProposee => (i === m.ligne ? { ...l, quantite: m.valeur } : l)) };
    }
  }
}
