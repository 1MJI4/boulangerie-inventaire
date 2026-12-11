// src/lib/appareilManager.ts
//
// Appareil manager sans code (11/12/2026) : l'iPhone ou le Mac personnel du
// manager est reconnu par le serveur (cookie « manager » de 30 jours, posé par
// POST /api/gestion). Sur cet appareil, le code de gestion n'est plus redemandé
// au choix du profil. Les tablettes des vendeurs ne changent pas.
//
// Règles pures, sans React : testées par `node --test`.

import { DEFINITIONS, type Profil } from './profils.ts';
import { nomDeclare } from './auth/identite.ts';

/** Ce que le serveur dit de cet appareil. `inconnu` : pas de réponse (hors réseau). */
export type EtatAppareilManager = 'inconnu' | 'oui' | 'non';

/** Le prénom tient sur 20 caractères : la signature reste sous les 40 de `nomDeclare`. */
const LONGUEUR_MAX_PRENOM = 20;
const SUFFIXE_SIGNATURE = ' - appareil manager';

/**
 * Faut-il le code de gestion pour passer à `cible` ? Non si le profil est libre,
 * déjà actif, ou si le serveur reconnaît cet appareil comme celui du manager.
 * `inconnu` (hors réseau) : le code reste demandé, comme avant.
 */
export function codeRequisPourProfil(
  cible: Profil,
  actuel: Profil | null,
  etat: EtatAppareilManager
): boolean {
  if (!DEFINITIONS[cible].protege) return false;
  if (cible === actuel) return false;
  if (etat === 'oui') return false;
  return true;
}

/** « Karim - appareil manager » ; '' sans prénom. Survit intacte à `nomDeclare`. */
export function signatureAccord(prenom: string): string {
  const propre = nomDeclare(prenom, LONGUEUR_MAX_PRENOM);
  return propre ? `${propre}${SUFFIXE_SIGNATURE}` : '';
}

/**
 * L'appareil était retenu comme celui du manager et le serveur dit qu'il ne
 * l'est plus (cookie expiré ou refermé) : on redemande le code. Hors réseau
 * (`inconnu`), on ne dit rien.
 */
export function doitRedemanderCode(
  profil: Profil | null,
  retenuIci: boolean,
  etat: EtatAppareilManager
): boolean {
  return profil === 'manager' && retenuIci && etat === 'non';
}

/**
 * Nouvel état retenu après une réponse du serveur. Une fois l'appareil dit
 * « non » (fenêtre « plus reconnu » ouverte), un serveur injoignable ne remet
 * pas « inconnu » : on garde le dernier état connu, la fenêtre reste affichée.
 */
export function etatApresReponse(
  precedent: EtatAppareilManager,
  frais: EtatAppareilManager
): EtatAppareilManager {
  if (frais === 'inconnu' && precedent === 'non') return 'non';
  return frais;
}
