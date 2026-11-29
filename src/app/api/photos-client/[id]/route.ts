// src/app/api/photos-client/[id]/route.ts
//
// GET : l'image d'une photo de client (toute tablette installée).
// `?vignette=1` : petite image pour les listes ; sans cela, l'image entière,
// celle qu'on imprime sur le gâteau (`?telecharger=1` la propose en fichier).

import { NextResponse } from 'next/server';
import { exigerRole } from '@/lib/auth/garde';
import { reponseEchec, traiterErreur } from '@/lib/erreurBase';
import { signaler } from '@/domaine/messages';
import { nouvelleReference } from '@/lib/journal';
import { dossierClients, estIdPhotoClient, lirePhotoClient, vignettePhotoClient } from '@/lib/photosClientDisque';

type Contexte = { params: Promise<{ id: string }> };
const SANS_CACHE = { 'Cache-Control': 'no-store' };

function introuvable(route: string) {
  const { corps, statut } = reponseEchec(signaler('ERR_DONNEE_INTROUVABLE', { reference: nouvelleReference() }, { champ: 'id' }), route);
  return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
}

export async function GET(request: Request, { params }: Contexte) {
  const garde = exigerRole(request, 'tablette', 'voir la photo d’un client');
  if (!garde.ok) return garde.reponse;
  const route = 'GET /api/photos-client/[id]';
  try {
    const { id } = await params;
    if (!estIdPhotoClient(id)) return introuvable(route);
    const dossier = dossierClients();
    if (!dossier.ok) {
      const { corps, statut } = reponseEchec(dossier, route);
      return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
    }
    const entiere = await lirePhotoClient(dossier.donnees, id);
    if (!entiere) return introuvable(route);
    const { searchParams } = new URL(request.url);
    const contenu = searchParams.get('vignette') === '1' ? await vignettePhotoClient(entiere) : entiere;
    return new Response(new Uint8Array(contenu), {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(contenu.length),
        // Photo d'un client : jamais gardée par un cache partagé, et pas au-delà de la journée.
        'Cache-Control': 'private, max-age=86400',
        ...(searchParams.get('telecharger') === '1' ? { 'Content-Disposition': `attachment; filename="photo-client-${id}.jpg"` } : {}),
      },
    });
  } catch (error) {
    const { corps, statut } = traiterErreur(error, route);
    return NextResponse.json(corps, { status: statut, headers: SANS_CACHE });
  }
}

export const dynamic = 'force-dynamic';
