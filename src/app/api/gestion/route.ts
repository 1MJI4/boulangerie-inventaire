// src/app/api/gestion/route.ts
//
// Ouverture de l'accès gérant sur une tablette déjà installée.
// Propriétaire : agent `securite`.
//
// POST { code, appareilManager? } : vérifie CODE_GESTION (durée constante, limite de tentatives
// par adresse, par tablette et globale) puis pose le cookie gérant signé, de
// courte durée, lié à cette tablette. Les routes réservées au gérant
// (tarifs, produits, gâteaux, réorganisation) ne lisent plus aucun code dans
// la requête : elles exigent ce cookie via `exigerRole(…, 'gerant')`.
//
// Réponse compatible avec les écrans existants :
//   succès → 200 { valide: true }
//   échec  → 403/429/503 { ok:false, niveau, code, message, error, valide:false, erreur }
//
// Si `appareilManager` vaut true, pose en plus le cookie « manager » (30 jours,
// lié à la tablette) : le gérant n'a plus à ressaisir le code sur cet appareil.
// S'il vaut explicitement false, efface le cookie « manager » ; absent, n'y touche pas.
//
// GET : dit si cette tablette a l'accès gérant et s'il vient de l'appareil manager.
// DELETE : referme l'accès gérant ET l'appareil manager de cette tablette.

import { NextResponse } from 'next/server';
import { signaler } from '@/domaine/messages';
import { LIMITEURS_GERANT, verifierCode } from '@/lib/auth/codes';
import { NOM_COOKIE_GERANT, NOM_COOKIE_MANAGER, adresseClient, lireConfiguration, optionsCookie } from '@/lib/auth/config';
import { appareilManagerActif, exigerRole, gerantActif, reponseEchec } from '@/lib/auth/garde';
import { lireDemandeGestion } from '@/lib/auth/demandeGestion';
import { creerJeton, dureeCookieSecondes, signerJeton } from '@/lib/auth/session';

export async function POST(request: Request) {
  const garde = exigerRole(request, 'tablette', 'ouvrir le profil manager');
  if (!garde.ok) return garde.reponse;

  const conf = lireConfiguration('gerant');
  if (!conf.ok) {
    const echec = signaler('ERR_CONFIGURATION_SERVEUR', { reference: conf.reference });
    return reponseEchec(echec, 503, { valide: false, erreur: echec.message });
  }

  let demande = lireDemandeGestion(null);
  try {
    demande = lireDemandeGestion(await request.json());
  } catch {
    // Corps illisible : traité comme un code incorrect (et compté).
  }
  const { code } = demande;

  const maintenant = Date.now();
  const verdict = verifierCode(
    code,
    conf.code,
    [`ip:${adresseClient(request.headers)}`, `tablette:${garde.acces.appareil}`],
    LIMITEURS_GERANT,
    maintenant
  );
  if (!verdict.ok) {
    const statut = verdict.code === 'ERR_TROP_DE_TENTATIVES' ? 429 : 403;
    return reponseEchec(verdict, statut, { valide: false, erreur: verdict.message });
  }

  const jeton = creerJeton('gerant', garde.acces.appareil, maintenant);
  // Appareil manager : si sa configuration manque, l'accès par code reste accordé
  // comme avant et on répond appareilManager:false (le gérant n'est jamais bloqué).
  const confManager = demande.appareilManager ? lireConfiguration('manager') : null;
  const retenu = confManager?.ok === true;
  const reponse = NextResponse.json(
    { valide: true, appareilManager: retenu },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  reponse.cookies.set(NOM_COOKIE_GERANT, signerJeton(jeton, conf.cle), optionsCookie(dureeCookieSecondes(jeton, maintenant)));
  if (confManager?.ok) {
    const jetonManager = creerJeton('manager', garde.acces.appareil, maintenant);
    reponse.cookies.set(
      NOM_COOKIE_MANAGER,
      signerJeton(jetonManager, confManager.cle),
      optionsCookie(dureeCookieSecondes(jetonManager, maintenant))
    );
  } else if (demande.oublierAppareilManager) {
    // « Non, une tablette du magasin » : l'appareil n'est plus celui du manager.
    reponse.cookies.set(NOM_COOKIE_MANAGER, '', optionsCookie(0));
  }
  return reponse;
}

export async function GET(request: Request) {
  const garde = exigerRole(request, 'tablette', "voir l'accès manager");
  if (!garde.ok) return garde.reponse;
  const maintenant = Date.now();
  return NextResponse.json(
    {
      gerant: gerantActif(request, garde.tablette, maintenant),
      appareilManager: appareilManagerActif(request, garde.tablette, maintenant),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function DELETE(request: Request) {
  const garde = exigerRole(request, 'tablette', 'fermer le profil manager');
  if (!garde.ok) return garde.reponse;
  const reponse = NextResponse.json({ valide: false }, { headers: { 'Cache-Control': 'no-store' } });
  reponse.cookies.set(NOM_COOKIE_GERANT, '', optionsCookie(0));
  reponse.cookies.set(NOM_COOKIE_MANAGER, '', optionsCookie(0));
  return reponse;
}

export const dynamic = 'force-dynamic';
