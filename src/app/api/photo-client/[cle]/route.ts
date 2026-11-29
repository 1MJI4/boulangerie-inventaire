// src/app/api/photo-client/[cle]/route.ts
//
// Dépôt PUBLIC d'une photo par le client, depuis son téléphone (29/11/2026).
// Pas de session : la clé de l'adresse est le jeton du dépôt (128 bits de
// hasard, ouvert par une tablette, valable un temps court). Exception au proxy
// déclarée dans src/lib/auth/chemins.ts.
//
// Cette route ne montre RIEN au client : ni commande, ni nom, ni photo déjà
// reçue — seulement « ouvert / combien de photos reçues ». Elle ne fait
// qu'accepter une image, bornée en poids, en nombre et en durée.
//
// GET    : état du dépôt (la page du client sait quoi afficher).
// POST   : une image (multipart, champ « image »).
// DELETE : `?id=` retire une photo DE CE DÉPÔT, tant qu'il est ouvert — le client
//          qui s'est trompé de photo la reprend lui-même.

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import { signaler } from '@/domaine/messages';
import type { Echec } from '@/domaine/resultat';
import { PHOTOS_MAX_PAR_DEPOT, estJetonDepot, validerDepotOuvert, validerPlacePhoto } from '@/domaine/photosClient';
import { MARGE_ENVELOPPE, TAILLE_MAX_IMAGE, refusFormatPhoto, refusImageManquante, refusPhotoTropLourde } from '@/components/commande/photosGestion';
import { dossierClients, ecrirePhotoClient, empreinteJeton, normaliserPhotoClient, retirerPhotoClient } from '@/lib/photosClientDisque';

type Contexte = { params: Promise<{ cle: string }> };
const SANS_CACHE = { 'Cache-Control': 'no-store' };

/** Forme du jeton, vérifiée en tête de chaque méthode ; son existence l'est juste après, en base. */
function cleValide(cle: string): boolean {
  return estJetonDepot(cle);
}

function refus(echec: Echec, route: string) {
  const { corps, statut } = reponseEchec(echec, route);
  return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
}

/** Jeton inconnu et dépôt refermé : même réponse (on ne dit pas lequel existe). */
const lienExpire = () => signaler('ERR_LIEN_PHOTO_EXPIRE', {}, { champ: 'lien' });

async function depotOuvert(cle: string, maintenant: number) {
  const depot = await prisma.depotPhoto.findUnique({
    where: { empreinte: empreinteJeton(cle) },
    select: { id: true, expireLe: true, _count: { select: { photos: true } } },
  });
  if (!depot) return null;
  return validerDepotOuvert(depot.expireLe.getTime(), maintenant).ok ? depot : null;
}

export async function GET(_requete: Request, { params }: Contexte) {
  const { cle } = await params;
  if (!cleValide(cle)) return refus(lienExpire(), 'GET /api/photo-client/[cle]');
  const route = 'GET /api/photo-client/[cle]';
  try {
    const depot = await depotOuvert(cle, Date.now());
    if (!depot) return refus(lienExpire(), route);
    return NextResponse.json({ recues: depot._count.photos, max: PHOTOS_MAX_PAR_DEPOT }, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export async function POST(requete: Request, { params }: Contexte) {
  const { cle } = await params;
  if (!cleValide(cle)) return refus(lienExpire(), 'POST /api/photo-client/[cle]');
  const route = 'POST /api/photo-client/[cle]';
  try {
    const longueur = Number(requete.headers.get('content-length'));
    if (Number.isFinite(longueur) && longueur > TAILLE_MAX_IMAGE + MARGE_ENVELOPPE) return refus(refusPhotoTropLourde(), route);

    const depot = await depotOuvert(cle, Date.now());
    if (!depot) return refus(lienExpire(), route);
    const place = validerPlacePhoto(depot._count.photos);
    if (!place.ok) return refus(place, route);

    let formulaire: FormData;
    try {
      formulaire = await requete.formData();
    } catch {
      return refus(signaler('ERR_SAISIE_INVALIDE', { champLibelle: 'photo' }, { champ: 'image' }), route);
    }
    const image = formulaire.get('image');
    if (!(image instanceof Blob) || image.size === 0) return refus(refusImageManquante(), route);
    if (image.size > TAILLE_MAX_IMAGE) return refus(refusPhotoTropLourde(), route);
    if (/hei[cf]/i.test(image.type)) return refus(refusFormatPhoto(), route);

    const dossier = dossierClients();
    if (!dossier.ok) return refus(dossier, route);
    const normalisee = await normaliserPhotoClient(new Uint8Array(await image.arrayBuffer()));
    if (!normalisee.ok) return refus(normalisee, route);

    const ligne = await prisma.photoClient.create({ data: { depotId: depot.id }, select: { id: true } });
    try {
      await ecrirePhotoClient(dossier.donnees, ligne.id, normalisee.donnees);
    } catch (e) {
      await prisma.photoClient.delete({ where: { id: ligne.id } }).catch(() => {});
      await retirerPhotoClient(dossier.donnees, ligne.id);
      throw e;
    }
    // Deux envois au même instant ont pu passer le contrôle ensemble : le surplus est retiré.
    const total = await prisma.photoClient.count({ where: { depotId: depot.id } });
    if (total > PHOTOS_MAX_PAR_DEPOT) {
      await prisma.photoClient.delete({ where: { id: ligne.id } }).catch(() => {});
      await retirerPhotoClient(dossier.donnees, ligne.id);
      return refus(signaler('ERR_TROP_DE_PHOTOS', { max: PHOTOS_MAX_PAR_DEPOT }, { champ: 'image' }), route);
    }
    return NextResponse.json({ id: ligne.id, recues: total, max: PHOTOS_MAX_PAR_DEPOT }, { status: 201, headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export async function DELETE(requete: Request, { params }: Contexte) {
  const { cle } = await params;
  if (!cleValide(cle)) return refus(lienExpire(), 'DELETE /api/photo-client/[cle]');
  const route = 'DELETE /api/photo-client/[cle]';
  try {
    const depot = await depotOuvert(cle, Date.now());
    if (!depot) return refus(lienExpire(), route);
    const id = Number(new URL(requete.url).searchParams.get('id'));
    const dossier = dossierClients();
    if (!dossier.ok) return refus(dossier, route);
    // Seulement une photo de CE dépôt : le jeton ne donne la main sur rien d'autre.
    const retirees = Number.isSafeInteger(id) && id > 0 ? await prisma.photoClient.deleteMany({ where: { id, depotId: depot.id } }) : { count: 0 };
    if (retirees.count > 0) await retirerPhotoClient(dossier.donnees, id);
    // Déjà retirée (par la tablette, ou deux touchers) : même réponse, l'état à jour.
    const recues = await prisma.photoClient.count({ where: { depotId: depot.id } });
    return NextResponse.json({ recues, max: PHOTOS_MAX_PAR_DEPOT }, { headers: SANS_CACHE });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export const dynamic = 'force-dynamic';
