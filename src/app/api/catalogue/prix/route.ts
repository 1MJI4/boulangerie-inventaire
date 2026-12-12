// src/app/api/catalogue/prix/route.ts
//
// Prix de tous les produits du tarif (R81) : le gérant les liste et en change un.
// Gérant seulement, lecture comprise. Le corps est lu par `corps.ts` (pur, testé) ;
// les règles sont dans le domaine via `src/catalogue/serveur.ts`.
// Droits : src/lib/auth/matrice.ts.

import { NextResponse } from 'next/server';
import { exigerRole } from '@/lib/auth/garde';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import { changerPrixDuTarif, listerPrixDuTarif } from '@/catalogue/serveur';
import { lirePatchPrix } from './corps';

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

/** Réponse : { produits: LignePrixTarif[] }. */
export async function GET(request: Request) {
  const garde = exigerRole(request, 'gerant', 'consulter les prix du tarif');
  if (!garde.ok) return garde.reponse;
  try {
    const r = await listerPrixDuTarif();
    if (!r.ok) return refus(r, 'GET /api/catalogue/prix');
    return NextResponse.json({ produits: r.donnees }, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'GET /api/catalogue/prix');
    return NextResponse.json(corps, { status: statut });
  }
}

/** Corps : { cleCatalogue, prix, par } (voir `lirePatchPrix`). Réponse 200 : PrixChange. */
export async function PATCH(request: Request) {
  const garde = exigerRole(request, 'gerant', 'changer le prix d\'un produit');
  if (!garde.ok) return garde.reponse;
  try {
    const c = lirePatchPrix(await lireCorps(request));
    if (!c.ok) return refus(c, 'PATCH /api/catalogue/prix');
    const r = await changerPrixDuTarif(c.donnees.cleCatalogue, c.donnees.prixCentimes, c.donnees.par);
    if (!r.ok) return refus(r, 'PATCH /api/catalogue/prix');
    return NextResponse.json(r.donnees, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'PATCH /api/catalogue/prix');
    return NextResponse.json(corps, { status: statut });
  }
}

export const dynamic = 'force-dynamic';
