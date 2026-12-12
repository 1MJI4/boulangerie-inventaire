// node --test src/app/api/assistant/gardeManager.test.ts
//
// POST et PATCH /api/assistant (route.ts, même enchaînement) : refusés (403 ERR_ASSISTANT_RESERVE_MANAGER) à une tablette
// qui a l'accès gérant mais pas le jeton `pp_manager` ; acceptés avec ce jeton.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleDeSignature, creerJeton, signerJeton } from '../../../lib/auth/session.ts';
import { NOM_COOKIE_GERANT, NOM_COOKIE_MANAGER, NOM_COOKIE_TABLETTE } from '../../../lib/auth/config.ts';
import { exigerRole } from '../../../lib/auth/garde.ts';
import { refuserSiPasManager } from './gardeManager.ts';

/** Ce que font POST et PATCH : exigerRole « tablette », puis le refus manager. */
function exigerManager(request: Request, action: string): { ok: true } | { ok: false; reponse: Response } {
  const garde = exigerRole(request, 'tablette', action);
  if (!garde.ok) return garde;
  const reserve = refuserSiPasManager(request, garde.tablette);
  return reserve ? { ok: false, reponse: reserve } : { ok: true };
}

// Valeurs de test, sans rapport avec la production.
const SECRET = 'secret-de-test-suffisamment-long-0123456789';
const CODE_T = 'tablette-test-1234';
const CODE_G = 'gerant-test-5678';
process.env.SESSION_SECRET = SECRET;
process.env.CODE_TABLETTE = CODE_T;
process.env.CODE_GESTION = CODE_G;
const CLE_T = cleDeSignature('tablette', SECRET, CODE_T)!;
const CLE_G = cleDeSignature('gerant', SECRET, CODE_G)!;
const CLE_M = cleDeSignature('manager', SECRET, CODE_G)!;
const APPAREIL = 'tablette-test-01';

function requete(methode: 'POST' | 'PATCH', cookies: Record<string, string>): Request {
  const entete = Object.entries(cookies).map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join('; ');
  return new Request('http://localhost/api/assistant', { method: methode, headers: { cookie: entete } });
}

const t = Date.now();
const tablette = signerJeton(creerJeton('tablette', APPAREIL, t), CLE_T);

for (const methode of ['POST', 'PATCH'] as const) {
  test(`${methode} : accès gérant (30 min) sans pp_manager → 403 ERR_ASSISTANT_RESERVE_MANAGER`, async () => {
    const g = exigerManager(
      requete(methode, { [NOM_COOKIE_TABLETTE]: tablette, [NOM_COOKIE_GERANT]: signerJeton(creerJeton('gerant', APPAREIL, t), CLE_G) }),
      'demander à l’assistant',
    );
    assert.equal(g.ok, false);
    if (g.ok) return;
    assert.equal(g.reponse.status, 403);
    assert.equal(((await g.reponse.json()) as { code: string }).code, 'ERR_ASSISTANT_RESERVE_MANAGER');
  });

  test(`${methode} : tablette seule → refusée`, () => {
    const g = exigerManager(requete(methode, { [NOM_COOKIE_TABLETTE]: tablette }), 'demander à l’assistant');
    assert.equal(g.ok, false);
  });

  test(`${methode} : pp_manager lié à une autre tablette → refusé`, () => {
    const g = exigerManager(
      requete(methode, { [NOM_COOKIE_TABLETTE]: tablette, [NOM_COOKIE_MANAGER]: signerJeton(creerJeton('manager', 'autre-02', t), CLE_M) }),
      'demander à l’assistant',
    );
    assert.equal(g.ok, false);
  });

  test(`${methode} : pp_manager de cette tablette → accepté`, () => {
    const g = exigerManager(
      requete(methode, { [NOM_COOKIE_TABLETTE]: tablette, [NOM_COOKIE_MANAGER]: signerJeton(creerJeton('manager', APPAREIL, t), CLE_M) }),
      'demander à l’assistant',
    );
    assert.equal(g.ok, true);
  });
}
