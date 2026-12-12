// src/lib/auth/demandeGestion.ts
//
// Lecture du corps de POST /api/gestion. L'appareil manager n'est demandé que
// par le booléen `true` : rien d'autre (texte, nombre, objet) ne vaut accord.
// Le booléen `false` explicite (« Non, une tablette du magasin ») oublie
// l'appareil manager ; champ absent (accord d'un déverrouillage) : on n'y touche pas.
// Propriétaire : agent `securite`.

export type DemandeGestion = {
  code: unknown;
  /** Retenir cet appareil comme celui du manager (booléen true seulement). */
  appareilManager: boolean;
  /** Effacer le cookie manager (booléen false explicite seulement). */
  oublierAppareilManager: boolean;
};

export function lireDemandeGestion(corps: unknown): DemandeGestion {
  if (!corps || typeof corps !== 'object') {
    return { code: null, appareilManager: false, oublierAppareilManager: false };
  }
  const champs = corps as Record<string, unknown>;
  return {
    code: champs.code,
    appareilManager: champs.appareilManager === true,
    oublierAppareilManager: champs.appareilManager === false,
  };
}
