// src/lib/photosClientDisque.ts
//
// Photos envoyées par les clients pour leur commande, SUR LE DISQUE du serveur :
// sous-dossier « clients » de DOSSIER_PHOTOS_MODELES. Fichier = « <id>.jpg »,
// id de la ligne PhotoClient. Ces photos sont faites pour être IMPRIMÉES sur un
// gâteau : on garde une image fine (3000 px, JPEG 90), réorientée, sans
// métadonnées (ni position GPS, ni modèle de téléphone).
// Effacées une semaine après le retrait (src/domaine/photosClient.ts).
// Serveur seulement (node:fs, node:crypto, sharp).

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { succes, type Resultat } from '../domaine/resultat.ts';
import { refusFormatPhoto } from '../components/commande/photosGestion.ts';
import { dossierPhotos } from './photosModelesDisque.ts';

export const COTE_MAX_PHOTO_CLIENT = 3000;
export const COTE_VIGNETTE_CLIENT = 480;
const PIXELS_MAX = 60_000_000;

/** Seul un identifiant numérique est un nom valide : aucun chemin possible. */
export const estIdPhotoClient = (v: unknown): v is string => typeof v === 'string' && /^[1-9][0-9]{0,9}$/.test(v);

/** Jeton du lien public : 128 bits de hasard. Seule son empreinte est gardée en base. */
export const nouveauJetonDepot = (): string => randomBytes(16).toString('hex');
export const empreinteJeton = (jeton: string): string => createHash('sha256').update(jeton).digest('hex');

export function dossierClients(): Resultat<string> {
  const d = dossierPhotos();
  return d.ok ? succes(join(d.donnees, 'clients')) : d;
}

export async function normaliserPhotoClient(entree: Uint8Array): Promise<Resultat<Buffer>> {
  try {
    const format = (await sharp(entree, { limitInputPixels: PIXELS_MAX }).metadata()).format;
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return refusFormatPhoto();
    const sortie = await sharp(entree, { limitInputPixels: PIXELS_MAX })
      .rotate()
      .resize({ width: COTE_MAX_PHOTO_CLIENT, height: COTE_MAX_PHOTO_CLIENT, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
    return succes(sortie);
  } catch {
    return refusFormatPhoto();
  }
}

/** Petite image pour les listes de la tablette (la grande reste intacte sur le disque). */
export async function vignettePhotoClient(contenu: Uint8Array): Promise<Buffer> {
  return sharp(contenu)
    .resize({ width: COTE_VIGNETTE_CLIENT, height: COTE_VIGNETTE_CLIENT, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 72 })
    .toBuffer();
}

export async function ecrirePhotoClient(dossier: string, id: number, contenu: Uint8Array): Promise<void> {
  await mkdir(dossier, { recursive: true });
  await writeFile(join(dossier, `${id}.jpg`), contenu);
}

export async function lirePhotoClient(dossier: string, id: string): Promise<Buffer | null> {
  if (!estIdPhotoClient(id)) return null;
  try {
    return await readFile(join(dossier, `${id}.jpg`));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException | null)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw e;
  }
}

export async function retirerPhotoClient(dossier: string, id: number): Promise<void> {
  await unlink(join(dossier, `${id}.jpg`)).catch(() => {});
}
