// node --test src/lib/auth/garde.test.ts
//
// Le garde accepte l'appareil manager comme un accès gérant, sur sa propre tablette.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleDeSignature, creerJeton, signerJeton, type TypeJeton } from './session.ts';
import { NOM_COOKIE_GERANT, NOM_COOKIE_MANAGER, NOM_COOKIE_TABLETTE } from './config.ts';
import { exigerRole, sourceAccesGerant, appareilManagerActif } from './garde.ts';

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
const JOUR = 86_400_000;

function requete(cookies: Record<string, string>): Request {
  const entete = Object.entries(cookies).map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join('; ');
  return new Request('http://localhost/api/test', { headers: { cookie: entete } });
}

function cookieTablette(maintenant: number): string {
  return signerJeton(creerJeton('tablette', APPAREIL, maintenant), CLE_T);
}

function jeton(type: TypeJeton, appareil: string, t: number, cle: Buffer): string {
  return signerJeton(creerJeton(type, appareil, t), cle);
}

function requeteManager(appareilDuJeton: string, t = Date.now()): Request {
  return requete({
    [NOM_COOKIE_TABLETTE]: cookieTablette(t),
    [NOM_COOKIE_MANAGER]: jeton('manager', appareilDuJeton, t, CLE_M),
  });
}

function assertRefus403(g: ReturnType<typeof exigerRole>) {
  assert.equal(g.ok, false);
  if (!g.ok) {
    assert.equal(g.statut, 403);
    assert.equal(g.reponse.status, 403);
    assert.equal(g.echec.code, 'ERR_DROIT_INSUFFISANT');
  }
}

test('appareil manager : vaut un accès gérant', () => {
  const g = exigerRole(requeteManager(APPAREIL), 'gerant', 'modifier un tarif');
  assert.equal(g.ok, true);
  if (g.ok) assert.equal(g.acces.role, 'gerant');
});

test('appareil manager : cookie copié sur une autre tablette → refusé', () => {
  const g = exigerRole(requeteManager('autre-appareil-02'), 'gerant', 'modifier un tarif');
  assertRefus403(g);
});

test('confusion de type : jeton gérant dans pp_manager, jeton manager dans pp_gerant → refusés', () => {
  const t = Date.now();
  const gerantDansManager = requete({
    [NOM_COOKIE_TABLETTE]: cookieTablette(t),
    [NOM_COOKIE_MANAGER]: jeton('gerant', APPAREIL, t, CLE_G),
  });
  assertRefus403(exigerRole(gerantDansManager, 'gerant', 'modifier un tarif'));

  const managerDansGerant = requete({
    [NOM_COOKIE_TABLETTE]: cookieTablette(t),
    [NOM_COOKIE_GERANT]: jeton('manager', APPAREIL, t, CLE_M),
  });
  assertRefus403(exigerRole(managerDansGerant, 'gerant', 'modifier un tarif'));
});

test('sourceAccesGerant : appareil-manager, code, ou null', () => {
  const t = Date.now();
  const tablette = creerJeton('tablette', APPAREIL, t);

  assert.equal(sourceAccesGerant(requeteManager(APPAREIL, t), tablette, t), 'appareil-manager');
  assert.equal(appareilManagerActif(requeteManager(APPAREIL, t), tablette, t), true);

  const parCode = requete({
    [NOM_COOKIE_TABLETTE]: cookieTablette(t),
    [NOM_COOKIE_GERANT]: jeton('gerant', APPAREIL, t, CLE_G),
  });
  assert.equal(sourceAccesGerant(parCode, tablette, t), 'code');
  assert.equal(appareilManagerActif(parCode, tablette, t), false);

  const aucun = requete({ [NOM_COOKIE_TABLETTE]: cookieTablette(t) });
  assert.equal(sourceAccesGerant(aucun, tablette, t), null);
});

test('appareil manager expiré (30 jours) : retombe sur le refus habituel', () => {
  const t0 = Date.now();
  const r = requete({
    [NOM_COOKIE_TABLETTE]: cookieTablette(t0),
    [NOM_COOKIE_MANAGER]: jeton('manager', APPAREIL, t0, CLE_M),
  });
  assert.equal(exigerRole(r, 'gerant', 'modifier un tarif', t0 + 29 * JOUR).ok, true);
  assertRefus403(exigerRole(r, 'gerant', 'modifier un tarif', t0 + 30 * JOUR));
});

test('pp_manager et pp_gerant valides ensemble : la source est « appareil-manager »', () => {
  const t = Date.now();
  const tablette = creerJeton('tablette', APPAREIL, t);
  const les2 = requete({
    [NOM_COOKIE_TABLETTE]: cookieTablette(t),
    [NOM_COOKIE_GERANT]: jeton('gerant', APPAREIL, t, CLE_G),
    [NOM_COOKIE_MANAGER]: jeton('manager', APPAREIL, t, CLE_M),
  });
  assert.equal(sourceAccesGerant(les2, tablette, t), 'appareil-manager');
});
