'use client';

// src/app/photo/[cle]/page.tsx
//
// La page que le CLIENT ouvre sur son propre téléphone en scannant le QR code
// de la tablette, ou en touchant le lien reçu par message (29/11/2026).
// Pas de session, pas de compte, rien de l'application : un bouton, sa photo
// part dans sa commande.
//
// La photo est réduite sur le téléphone avant l'envoi (3000 px : largement
// assez pour l'imprimer sur un gâteau) — sur un réseau faible, 2 Mo passent
// là où 12 Mo échouent. Aucune règle ici : le serveur décide (lien encore
// ouvert, nombre de photos, format).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { echecReseau, lireReponse } from '@/components/commande/modele';

const COTE_MAX = 3000;

type Etat = { recues: number; max: number };

/** Réduit l'image (côté le plus long ≤ 3000 px, JPEG). En cas d'échec, le fichier d'origine part tel quel. */
async function reduire(fichier: File): Promise<Blob> {
  try {
    const image = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
    const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
    const toile = document.createElement('canvas');
    toile.width = Math.round(image.width * echelle);
    toile.height = Math.round(image.height * echelle);
    const contexte = toile.getContext('2d');
    if (!contexte) return fichier;
    contexte.drawImage(image, 0, 0, toile.width, toile.height);
    image.close();
    const reduite = await new Promise<Blob | null>((resoudre) => toile.toBlob(resoudre, 'image/jpeg', 0.92));
    return reduite ?? fichier;
  } catch {
    return fichier;
  }
}

export default function DepotPhotoClient() {
  const { cle } = useParams<{ cle: string }>();
  const [etat, setEtat] = useState<Etat | null>(null);
  const [ferme, setFerme] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<{ fait: number; total: number } | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [apercus, setApercus] = useState<string[]>([]);
  const champ = useRef<HTMLInputElement>(null);

  const adresse = `/api/photo-client/${encodeURIComponent(cle ?? '')}`;

  const lire = useCallback(async () => {
    try {
      const r = await lireReponse<Etat>(await fetch(adresse, { cache: 'no-store' }));
      if (r.ok) setEtat(r.donnees);
      else setFerme(r.message);
    } catch {
      const e = echecReseau();
      setRefus(e.ok ? null : e.message);
    }
  }, [adresse]);

  useEffect(() => {
    void lire();
  }, [lire]);

  const envoyer = async (fichiers: File[]) => {
    if (fichiers.length === 0 || envoi) return;
    setRefus(null);
    setEnvoi({ fait: 0, total: fichiers.length });
    for (let i = 0; i < fichiers.length; i++) {
      try {
        const corps = new FormData();
        corps.append('image', await reduire(fichiers[i]), 'photo.jpg');
        const r = await lireReponse<Etat>(await fetch(adresse, { method: 'POST', body: corps }));
        if (!r.ok) {
          setRefus(r.message);
          if (r.code === 'ERR_LIEN_PHOTO_EXPIRE') setFerme(r.message);
          break;
        }
        setEtat(r.donnees);
        setApercus((a) => [...a, URL.createObjectURL(fichiers[i])]);
        setEnvoi({ fait: i + 1, total: fichiers.length });
      } catch {
        const e = echecReseau();
        setRefus(e.ok ? 'La photo n’est pas partie. Réessayez, s’il vous plaît.' : e.message);
        break;
      }
    }
    setEnvoi(null);
    if (champ.current) champ.current.value = '';
  };

  const envoyees = apercus.length;
  const plein = etat !== null && etat.recues >= etat.max;

  return (
    <div className="flex min-h-[80dvh] flex-col">
      <p className="text-sm font-semibold uppercase tracking-wide text-ink-2">Pain Pâtisserie</p>
      <h1 className="mt-1 text-2xl font-semibold text-ink text-balance">Votre photo pour la commande</h1>

      {ferme && envoyees === 0 ? (
        <p role="alert" className="mt-6 rounded-2xl bg-alerte-doux p-4 text-base text-ink">
          {ferme}
        </p>
      ) : (
        <>
          {envoyees > 0 ? (
            <div role="status" className="mt-6 rounded-2xl bg-ok-doux p-4">
              <p className="text-lg font-semibold text-ink">
                ✓ {envoyees > 1 ? `${envoyees} photos bien reçues` : 'Photo bien reçue'}
              </p>
              <p className="mt-1 text-base text-ink-2">Le magasin la voit dans votre commande. Vous pouvez fermer cette page.</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {apercus.map((src) => (
                  <li key={src}>
                    {/* Aperçu local de la photo du client : pas une image du site. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="Photo envoyée" className="h-20 w-20 rounded-xl object-cover" />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-base text-ink-2">
              Choisissez la photo à imprimer sur votre gâteau. Elle arrive directement au magasin.
            </p>
          )}

          {refus ? (
            <p role="alert" className="mt-4 rounded-2xl bg-alerte-doux p-4 text-base text-ink">
              {refus}
            </p>
          ) : null}

          {ferme || plein ? null : (
            <label
              className={`mt-6 flex min-h-16 cursor-pointer items-center justify-center rounded-2xl bg-accent px-5 text-center text-lg font-semibold text-accent-texte ${
                envoi || etat === null ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              {envoi
                ? `Envoi en cours… ${Math.min(envoi.fait + 1, envoi.total)} / ${envoi.total}`
                : etat === null
                  ? 'Un instant…'
                  : envoyees > 0
                    ? 'Envoyer une autre photo'
                    : 'Choisir ma photo'}
              <input
                ref={champ}
                type="file"
                // Formats nommés : l'iPhone convertit alors lui-même ses photos HEIC en JPEG.
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={envoi !== null || etat === null}
                onChange={(e) => void envoyer(Array.from(e.target.files ?? []))}
                className="sr-only"
              />
            </label>
          )}
        </>
      )}

      <p className="mt-auto pt-10 text-sm text-ink-2">
        Votre photo sert uniquement à préparer votre commande. Elle est effacée une semaine après le retrait.
      </p>
    </div>
  );
}
