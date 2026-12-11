// src/lib/auth/demandeGestion.ts
//
// Lecture du corps de POST /api/gestion. L'appareil manager n'est demandé que
// par le booléen `true` : rien d'autre (texte, nombre, objet) ne vaut accord.
// Propriétaire : agent `securite`.

export function lireDemandeGestion(corps: unknown): { code: unknown; appareilManager: boolean } {
  if (!corps || typeof corps !== 'object') return { code: null, appareilManager: false };
  const champs = corps as Record<string, unknown>;
  return { code: champs.code, appareilManager: champs.appareilManager === true };
}
