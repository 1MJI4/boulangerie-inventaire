'use client';

// src/components/assistant/reduireCapture.ts
//
// Réduction d'une capture d'écran DANS LE NAVIGATEUR avant l'envoi à l'assistant
// (12/12/2026) : plus grand côté 1568 px, JPEG, essais de plus en plus légers
// jusqu'à passer sous le poids maximal (réglages et décisions : `images.ts`).
// L'orientation de l'appareil photo est appliquée au décodage. Image illisible
// (HEIC sur certains appareils, fichier abîmé) ou trop lourde : refus clair,
// rien n'est envoyé. L'image réduite reste dans la mémoire de la page.

import { succes, type Resultat } from '@/domaine/resultat';
import { dimensionsReduites } from '@/components/commande/photosGestion';
import { ESSAIS_REDUCTION, TYPE_IMAGE_REDUITE, imageAssezLegere, refusImageIllisible, refusImageTropLourde } from './images';

export type CaptureReduite = {
  mediaType: typeof TYPE_IMAGE_REDUITE;
  donneesBase64: string;
  /** Adresse locale de la vignette (à libérer par `URL.revokeObjectURL`). */
  apercu: string;
};

type Decodee = { source: CanvasImageSource; largeur: number; hauteur: number; liberer: () => void };

async function decoder(fichier: Blob): Promise<Decodee | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
      return { source: b, largeur: b.width, hauteur: b.height, liberer: () => b.close() };
    } catch {
      /* navigateur plus ancien : passage par une balise image */
    }
  }
  const adresse = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = adresse;
    await img.decode();
    return { source: img, largeur: img.naturalWidth, hauteur: img.naturalHeight, liberer: () => URL.revokeObjectURL(adresse) };
  } catch {
    URL.revokeObjectURL(adresse);
    return null;
  }
}

function dessiner(image: Decodee, cote: number, qualite: number): Promise<Blob | null> {
  const d = dimensionsReduites(image.largeur, image.hauteur, cote);
  if (!d) return Promise.resolve(null);
  const toile = document.createElement('canvas');
  toile.width = d.largeur;
  toile.height = d.hauteur;
  const ctx = toile.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  // Fond blanc : une capture PNG transparente ne devient pas noire en JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, d.largeur, d.hauteur);
  ctx.drawImage(image.source, 0, 0, d.largeur, d.hauteur);
  return new Promise((ok) => toile.toBlob(ok, TYPE_IMAGE_REDUITE, qualite));
}

function base64De(blob: Blob): Promise<string | null> {
  return new Promise((ok) => {
    const lecteur = new FileReader();
    lecteur.onload = () => {
      const url = typeof lecteur.result === 'string' ? lecteur.result : '';
      const virgule = url.indexOf(',');
      ok(virgule > 0 ? url.slice(virgule + 1) : null);
    };
    lecteur.onerror = () => ok(null);
    lecteur.readAsDataURL(blob);
  });
}

/** Capture choisie → JPEG réduit, en base64, prêt à envoyer ; ou le refus à montrer. */
export async function reduireCapture(fichier: Blob): Promise<Resultat<CaptureReduite>> {
  if (fichier.type !== '' && !fichier.type.startsWith('image/')) return refusImageIllisible();
  const image = await decoder(fichier);
  if (!image) return refusImageIllisible();
  try {
    let produite = false;
    for (const essai of ESSAIS_REDUCTION) {
      const blob = await dessiner(image, essai.cote, essai.qualite);
      if (!blob) continue;
      produite = true;
      if (!imageAssezLegere(blob.size)) continue;
      const donneesBase64 = await base64De(blob);
      if (!donneesBase64) return refusImageIllisible();
      return succes({ mediaType: TYPE_IMAGE_REDUITE, donneesBase64, apercu: URL.createObjectURL(blob) });
    }
    return produite ? refusImageTropLourde() : refusImageIllisible();
  } finally {
    image.liberer();
  }
}
