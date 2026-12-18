// src/app/api/catalogue/tailles/route.ts
//
// Tailles des gâteaux (R87) : le gérant ouvre ou ferme une taille. Gérant seulement,
// lecture comprise. Le corps est lu par `corps.ts` (pur, testé) ; les règles sont dans
// le domaine (`src/domaine/taillesReglables.ts`) via `src/catalogue/taillesBase.ts`.
// Droits : src/lib/auth/matrice.ts.

import { NextResponse } from 'next/server';
import { exigerRole } from '@/lib/auth/garde';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import { changerTaille, lireGateauxReglables } from '@/catalogue/taillesBase';
import { dateDuJour } from '@/lib/dateProduction';
import { lireCorpsTaille } from './corps';

const SANS_CACHE = { 'Cache-Control': 'no-store' };

function refus(echec: Parameters<typeof reponseEchec>[0], route: string) {
  const { corps, statut } = reponseEchec(echec, route);
  return NextResponse.json(corps, { status: statut });
}

async function lireCorps(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** Réponse : { gateaux: GateauReglableVue[] }. */
export async function GET(request: Request) {
  const garde = exigerRole(request, 'gerant', 'consulter les tailles des gâteaux');
  if (!garde.ok) return garde.reponse;
  try {
    const r = await lireGateauxReglables(dateDuJour());
    if (!r.ok) return refus(r, 'GET /api/catalogue/tailles');
    return NextResponse.json({ gateaux: r.donnees }, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'GET /api/catalogue/tailles');
    return NextResponse.json(corps, { status: statut });
  }
}

/** Corps : { cle, fermer, par } (voir `lireCorpsTaille`). Réponse 200 : EtatTaille. */
export async function POST(request: Request) {
  const garde = exigerRole(request, 'gerant', 'ouvrir ou fermer une taille de gâteau');
  if (!garde.ok) return garde.reponse;
  try {
    const c = lireCorpsTaille(await lireCorps(request));
    if (!c.ok) return refus(c, 'POST /api/catalogue/tailles');
    const r = await changerTaille(c.donnees, dateDuJour());
    if (!r.ok) return refus(r, 'POST /api/catalogue/tailles');
    return NextResponse.json(r.donnees, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'POST /api/catalogue/tailles');
    return NextResponse.json(corps, { status: statut });
  }
}

export const dynamic = 'force-dynamic';
