// src/app/api/catalogue/produits/route.ts
//
// Produits (simples et gâteaux) ajoutés au catalogue par le gérant, depuis l'écran
// des réglages. Gérant seulement, pour la lecture comme pour l'écriture : l'écran
// de commande, lui, lit les produits ajoutés par le catalogue.
// Le corps est lu par `corps.ts` (pur, testé) ; les règles sont dans le domaine
// (`src/domaine/ajoutProduit.ts`) via `src/catalogue/serveur.ts`.
// Droits : src/lib/auth/matrice.ts.

import { NextResponse } from 'next/server';
import { exigerRole } from '@/lib/auth/garde';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import type { Resultat } from '@/domaine/resultat';
import {
  ajouterGateau,
  ajouterProduitSimple,
  basculerProduitAjoute,
  basculerTaille,
  changerPrixAjoute,
  completerGateau,
  contexteAjout,
  listerProduitsAjoutes,
  renommerProduitAjoute,
  type ProduitAjouteVue,
} from '@/catalogue/serveur';
import { lirePatch, lirePost } from './corps';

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

/** Réponse : { produits, rayons, taillesStandard }. */
export async function GET(request: Request) {
  const garde = exigerRole(request, 'gerant', 'gérer les produits ajoutés');
  if (!garde.ok) return garde.reponse;
  try {
    const [produits, contexte] = await Promise.all([listerProduitsAjoutes(), contexteAjout()]);
    if (!produits.ok) return refus(produits, 'GET /api/catalogue/produits');
    if (!contexte.ok) return refus(contexte, 'GET /api/catalogue/produits');
    return NextResponse.json(
      { produits: produits.donnees, rayons: contexte.donnees.rayons, taillesStandard: contexte.donnees.taillesStandard },
      { headers: SANS_CACHE },
    );
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'GET /api/catalogue/produits');
    return NextResponse.json(corps, { status: statut });
  }
}

/** Corps : voir `lirePost` (corps.ts). Réponse 201 : ProduitAjouteVue. */
export async function POST(request: Request) {
  const garde = exigerRole(request, 'gerant', 'ajouter un produit');
  if (!garde.ok) return garde.reponse;
  try {
    const c = lirePost(await lireCorps(request));
    if (!c.ok) return refus(c, 'POST /api/catalogue/produits');
    const r = c.donnees.type === 'simple'
      ? await ajouterProduitSimple(c.donnees.saisie, c.donnees.par)
      : await ajouterGateau(c.donnees.saisie, c.donnees.par);
    if (!r.ok) return refus(r, 'POST /api/catalogue/produits');
    return NextResponse.json(r.donnees, { status: 201 });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'POST /api/catalogue/produits');
    return NextResponse.json(corps, { status: statut });
  }
}

/** Corps : voir `lirePatch` (corps.ts). Réponse 200 : ProduitAjouteVue. */
export async function PATCH(request: Request) {
  const garde = exigerRole(request, 'gerant', 'modifier un produit ajouté');
  if (!garde.ok) return garde.reponse;
  try {
    const c = lirePatch(await lireCorps(request));
    if (!c.ok) return refus(c, 'PATCH /api/catalogue/produits');
    const m = c.donnees;
    let r: Resultat<ProduitAjouteVue>;
    switch (m.action) {
      case 'prix':
        r = await changerPrixAjoute(m.cleCatalogue, m.prixCentimes, m.par);
        break;
      case 'basculer':
        r = await basculerProduitAjoute(m.cle, m.type, m.actif);
        break;
      case 'ajouterTaille':
        r = await completerGateau(m.cle, { taille: { parts: m.parts, prixCentimes: m.prixCentimes } }, m.par);
        break;
      case 'basculerTaille':
        r = await basculerTaille(m.cle, m.parts, m.actif);
        break;
      case 'parPersonne':
        r = await completerGateau(m.cle, { parPersonne: { prixCentimes: m.prixCentimes, minimum: m.minimum } }, m.par);
        break;
      case 'renommer':
        r = await renommerProduitAjoute(m.cle, m.type, m.nom);
        break;
    }
    if (!r.ok) return refus(r, 'PATCH /api/catalogue/produits');
    return NextResponse.json(r.donnees);
  } catch (error) {
    const { corps, statut } = traiterErreur(error, 'PATCH /api/catalogue/produits');
    return NextResponse.json(corps, { status: statut });
  }
}

export const dynamic = 'force-dynamic';
