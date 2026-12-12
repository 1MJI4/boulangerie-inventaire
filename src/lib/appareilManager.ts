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
 *
 * `fermetureARefaire` : le profil Manager a été quitté sans que le serveur
 * confirme la fermeture (wifi faible) ; le cookie a pu survivre. Tant que la
 * fermeture n'est pas confirmée, le code est exigé quoi que dise le serveur.
 */
export function codeRequisPourProfil(
  cible: Profil,
  actuel: Profil | null,
  etat: EtatAppareilManager,
  fermetureARefaire = false
): boolean {
  if (!DEFINITIONS[cible].protege) return false;
  if (cible === actuel) return false;
  if (fermetureARefaire) return true;
  if (etat === 'oui') return false;
  return true;
}

/**
 * Code juste et appareil retenu par le serveur (POST) : état à garder après le
 * GET de confirmation. Sans réponse (`inconnu`), on se fie au POST qui vient de
 * répondre « retenu » ; seul un « non » frais (cookie refusé) l'emporte.
 */
export function etatApresCodeRetenu(frais: EtatAppareilManager): EtatAppareilManager {
  return frais === 'non' ? 'non' : 'oui';
}

/**
 * La fenêtre d'accord interroge-t-elle le serveur ? Pas sur une tablette de
 * vendeur (« non ») : formulaire tout de suite, aucun appel.
 */
export function interrogerPourAccord(etatEnCache: EtatAppareilManager): boolean {
  return etatEnCache !== 'non';
}

/** Prénom tel qu'il sera retenu : nettoyé, 20 caractères au plus ; '' s'il ne reste rien. */
export function prenomNettoye(prenom: string): string {
  return nomDeclare(prenom, LONGUEUR_MAX_PRENOM);
}

/** « Karim - appareil manager » ; '' sans prénom. Survit intacte à `nomDeclare`. */
export function signatureAccord(prenom: string): string {
  const propre = prenomNettoye(prenom);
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

/** Ce que montre la fenêtre d'accord du manager. */
export type AffichageAccesGerant = 'accord-direct' | 'prenom-seul' | 'verification' | 'formulaire';

/**
 * Quelle fenêtre d'accord afficher. L'accord se donne **seulement sur une réponse
 * fraîche** du serveur (`frais`, demandée à l'ouverture de la fenêtre) : un « oui »
 * gardé en mémoire peut être périmé (Manager fermé ailleurs, code changé), et
 * accorder dessus ferait tourner les écrans en rond.
 * Réponse fraîche « oui » : accord direct si le prénom est retenu, sinon le prénom
 * seul (Safari a pu effacer la mémoire locale). Pas encore de réponse :
 * « Vérification… » 3 s au plus (`delaiPasse`), puis le formulaire habituel.
 * Tablette de vendeur (état en cache « non », aucun appel) : formulaire tout de suite.
 */
export function affichageAccesGerant(
  etatEnCache: EtatAppareilManager,
  frais: EtatAppareilManager | null,
  prenom: string,
  delaiPasse: boolean
): AffichageAccesGerant {
  if (frais === 'oui') return signatureAccord(prenom) ? 'accord-direct' : 'prenom-seul';
  if (frais === null && interrogerPourAccord(etatEnCache) && !delaiPasse) return 'verification';
  return 'formulaire';
}
