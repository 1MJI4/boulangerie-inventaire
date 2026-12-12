// src/app/api/assistant/gardeManager.ts
//
// Droit d'écriture sur l'assistant (POST, PATCH), à la suite de `exigerRole(…, 'tablette', …)` :
// le jeton `pp_manager` lié à CETTE tablette est exigé. Une élévation gérant de 30 min ne suffit pas.
// Fichier à part, importations relatives : testé sans Next (`gardeManager.test.ts`).

import { signaler } from '../../../domaine/messages.ts';
import { appareilManagerActif, reponseEchec } from '../../../lib/auth/garde.ts';
import type { Jeton } from '../../../lib/auth/session.ts';
import { statutHttp } from '../../../lib/erreurBase.ts';

/** null si l'appareil est reconnu comme celui du manager ; sinon le refus 403 à renvoyer tel quel. */
export function refuserSiPasManager(request: Request, tablette: Jeton): Response | null {
  if (appareilManagerActif(request, tablette)) return null;
  const echec = signaler('ERR_ASSISTANT_RESERVE_MANAGER', {});
  return reponseEchec(echec, statutHttp(echec));
}
