// src/app/api/produits/hors-liste/route.ts
//
// Produit ajouté par un vendeur PENDANT le comptage (propriétaire, 29/11/2026).
//
//   POST  : le vendeur écrit le nom → le produit entre dans la liste
//           d'INVENTAIRE (LOI 10 : jamais le catalogue de commande), marqué
//           « à ranger », en fin de liste. Le manager est prévenu.
//   PATCH : le manager le range (rayon → fin de ce rayon), corrige son nom,
//           ou le retire s'il a été ajouté par erreur. Ne touche QUE les
//           produits encore « à ranger » : le reste de la liste se modifie
//           avec l'accès gérant (PUT /api/produits).
//
// Les règles (nom, doublon) sont celles du domaine (`validerNomProduitHorsListe`).

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import { exigerRole } from '@/lib/auth/garde';
import { signaler } from '@/domaine/messages';
import { validerNomProduitHorsListe } from '@/domaine/inventaire';
import { notifProduitARanger } from '@/domaine/notifications';
import { notifierManager } from '@/lib/serveur/notifications';

const ROUTE_POST = 'POST /api/produits/hors-liste';
const ROUTE_PATCH = 'PATCH /api/produits/hors-liste';

/** Rayon provisoire et place en fin de liste, tant que le manager n'a pas rangé le produit. */
const CATEGORIE_A_RANGER = 'À ranger';
const ORDRE_FIN_DE_LISTE = 9999;

const CHAMPS = { id: true, nom: true, ordre: true, categorie: true, poste: true, actif: true, unite: true, piecesParPlateau: true, aRanger: true, indication: true, aLaFin: true } as const;

function refus(echec: Parameters<typeof reponseEchec>[0], route: string) {
  const { corps, statut } = reponseEchec(echec, route);
  return NextResponse.json(corps, { status: statut });
}

/** Tous les noms de la liste d'inventaire, retirés compris (un nom reste unique). */
async function nomsExistants(saufId?: number): Promise<string[]> {
  const produits = await prisma.produit.findMany({ select: { id: true, nom: true } });
  return produits.filter((p) => p.id !== saufId).map((p) => p.nom);
}

export async function POST(request: Request) {
  const garde = exigerRole(request, 'tablette', 'ajouter un produit au comptage');
  if (!garde.ok) return garde.reponse;
  try {
    const corps = (await request.json().catch(() => null)) as { nom?: unknown; unite?: unknown } | null;
    // LOI 2 : l'unité est dite par le vendeur (pièce par défaut), jamais déduite du nom.
    if (corps?.unite !== undefined && corps.unite !== 'piece' && corps.unite !== 'kg') {
      return refus(signaler('ERR_UNITE_INCOHERENTE', {}, { champ: 'unite' }), ROUTE_POST);
    }
    const nom = validerNomProduitHorsListe(corps?.nom, await nomsExistants());
    if (!nom.ok) return refus(nom, ROUTE_POST);

    const produit = await prisma.produit.create({
      data: {
        nom: nom.donnees,
        categorie: CATEGORIE_A_RANGER,
        ordre: ORDRE_FIN_DE_LISTE,
        unite: corps?.unite === 'kg' ? 'kg' : 'piece',
        aRanger: true,
      },
      select: CHAMPS,
    });

    // Le manager est prévenu ; une notification qui ne part pas ne fait pas échouer l'ajout.
    await notifierManager(notifProduitARanger(produit.id, produit.nom)).catch(() => {});

    return NextResponse.json({ ok: true, produit });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, ROUTE_POST);
    return NextResponse.json(corps, { status: statut });
  }
}

export async function PATCH(request: Request) {
  const garde = exigerRole(request, 'tablette', 'ranger un produit ajouté au comptage');
  if (!garde.ok) return garde.reponse;
  try {
    const corps = (await request.json().catch(() => null)) as
      | { id?: unknown; categorie?: unknown; nom?: unknown; retirer?: unknown }
      | null;
    const id = Number(corps?.id);
    const produit = Number.isSafeInteger(id)
      ? await prisma.produit.findUnique({ where: { id }, select: { id: true, nom: true, aRanger: true } })
      : null;
    if (!produit || !produit.aRanger) {
      return refus(signaler('ERR_PRODUIT_INCONNU', { liste: 'inventaire' }, { champ: 'id' }), ROUTE_PATCH);
    }

    // Ajouté par erreur : retiré des listes, son comptage éventuel est conservé.
    if (corps?.retirer === true) {
      await prisma.produit.update({ where: { id }, data: { actif: false, aRanger: false } });
      return NextResponse.json({ ok: true, retire: true });
    }

    let nom = produit.nom;
    if (corps?.nom !== undefined && corps.nom !== produit.nom) {
      const valide = validerNomProduitHorsListe(corps.nom, await nomsExistants(id));
      if (!valide.ok) return refus(valide, ROUTE_PATCH);
      nom = valide.donnees;
    }

    // Le rayon est choisi parmi ceux qui existent (donnée) : jamais un rayon inventé par une faute de frappe.
    const categorie = typeof corps?.categorie === 'string' ? corps.categorie : '';
    const duRayon = await prisma.produit.findMany({
      where: { categorie, actif: true, aRanger: false },
      select: { ordre: true },
      orderBy: { ordre: 'desc' },
      take: 1,
    });
    if (categorie === '' || duRayon.length === 0) {
      return refus(signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'rayon' }, { champ: 'categorie' }), ROUTE_PATCH);
    }

    // Fin du rayon choisi : les produits des rayons suivants reculent d'une place.
    const place = duRayon[0].ordre + 1;
    const [, range] = await prisma.$transaction([
      prisma.produit.updateMany({ where: { ordre: { gte: place }, aRanger: false }, data: { ordre: { increment: 1 } } }),
      prisma.produit.update({ where: { id }, data: { nom, categorie, ordre: place, aRanger: false }, select: CHAMPS }),
    ]);
    return NextResponse.json({ ok: true, produit: range });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, ROUTE_PATCH);
    return NextResponse.json(corps, { status: statut });
  }
}
