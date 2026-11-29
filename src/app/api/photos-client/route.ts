// src/app/api/photos-client/route.ts
//
// Photos des clients, côté TABLETTE (29/11/2026).
//
// POST   : ouvre un dépôt (QR code au comptoir, ou lien à envoyer) et rend son
//          jeton — la seule fois où il est lisible : la base n'en garde que
//          l'empreinte. Avec `commandeId`, le dépôt est rattaché tout de suite ;
//          sinon il le sera à la validation de la commande (POST /api/commandes).
// GET    : les photos reçues pour des dépôts (`depots=1,2`) et/ou une commande
//          (`commandeId=5`). La tablette l'appelle pendant que le QR est affiché.
// DELETE : retire une photo (mauvaise photo, envoyée par erreur).

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { exigerRole } from '@/lib/auth/garde';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import { signaler } from '@/domaine/messages';
import type { Echec } from '@/domaine/resultat';
import { nouvelleReference } from '@/lib/journal';
import { PHOTOS_CLIENT_ACTIVES, PHOTOS_MAX_PAR_DEPOT, echeanceDepot, estModeDepot } from '@/domaine/photosClient';
import { dossierClients, empreinteJeton, nouveauJetonDepot, retirerPhotoClient } from '@/lib/photosClientDisque';
import { adressePublique } from '@/lib/serveur/adressePublique';

const SANS_CACHE = { 'Cache-Control': 'no-store' };

function refus(echec: Echec, route: string) {
  const { corps, statut } = reponseEchec(echec, route);
  return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
}

const entierPositif = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export async function POST(request: Request) {
  const garde = exigerRole(request, 'tablette', 'recevoir la photo d’un client');
  if (!garde.ok) return garde.reponse;
  const route = 'POST /api/photos-client';
  try {
    // En pause (propriétaire, 29/11/2026) : aucun nouveau dépôt, même demandé par une tablette restée ouverte.
    if (!PHOTOS_CLIENT_ACTIVES) return refus(signaler('ERR_LIEN_PHOTO_EXPIRE', {}, { champ: 'mode' }), route);
    const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const mode = corps?.mode;
    if (!estModeDepot(mode)) return refus(signaler('ERR_SAISIE_INVALIDE', { champLibelle: 'façon de recevoir la photo' }, { champ: 'mode' }), route);

    let commandeId: number | null = null;
    if (corps?.commandeId !== undefined && corps?.commandeId !== null) {
      commandeId = entierPositif(corps.commandeId);
      const commande = commandeId ? await prisma.commande.findUnique({ where: { id: commandeId }, select: { id: true } }) : null;
      if (!commande) return refus(signaler('ERR_DONNEE_INTROUVABLE', { reference: nouvelleReference() }, { champ: 'commandeId' }), route);
    }

    const maintenant = Date.now();
    const jeton = nouveauJetonDepot();
    const depot = await prisma.depotPhoto.create({
      data: { empreinte: empreinteJeton(jeton), expireLe: new Date(echeanceDepot(mode, maintenant)), commandeId },
      select: { id: true, expireLe: true },
    });
    return NextResponse.json(
      // `base` : adresse propre à montrer au client, si le gérant en a déclaré une (sinon null).
      { depotId: depot.id, jeton, expireLe: depot.expireLe.toISOString(), max: PHOTOS_MAX_PAR_DEPOT, base: adressePublique() },
      { status: 201, headers: SANS_CACHE },
    );
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export async function GET(request: Request) {
  const garde = exigerRole(request, 'tablette', 'voir les photos des clients');
  if (!garde.ok) return garde.reponse;
  const route = 'GET /api/photos-client';
  try {
    const { searchParams } = new URL(request.url);
    const depots = (searchParams.get('depots') ?? '')
      .split(',')
      .map(entierPositif)
      .filter((n): n is number => n !== null)
      .slice(0, 50);
    const commandeId = entierPositif(searchParams.get('commandeId'));
    if (depots.length === 0 && commandeId === null) return NextResponse.json([], { headers: SANS_CACHE });

    const photos = await prisma.photoClient.findMany({
      where: {
        OR: [
          ...(depots.length > 0 ? [{ depotId: { in: depots } }] : []),
          ...(commandeId !== null ? [{ depot: { commandeId } }] : []),
        ],
      },
      orderBy: { id: 'asc' },
      select: { id: true, depotId: true, recueLe: true },
    });
    return NextResponse.json(photos, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export async function DELETE(request: Request) {
  const garde = exigerRole(request, 'tablette', 'retirer la photo d’un client');
  if (!garde.ok) return garde.reponse;
  const route = 'DELETE /api/photos-client';
  try {
    const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const id = entierPositif(corps?.id);
    const dossier = dossierClients();
    if (!dossier.ok) return refus(dossier, route);
    const n = id ? await prisma.photoClient.deleteMany({ where: { id } }) : { count: 0 };
    if (!id || n.count === 0) return refus(signaler('ERR_DONNEE_INTROUVABLE', { reference: nouvelleReference() }, { champ: 'id' }), route);
    await retirerPhotoClient(dossier.donnees, id);
    return NextResponse.json({ ok: true }, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export const dynamic = 'force-dynamic';
