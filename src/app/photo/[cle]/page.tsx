'use client';

// src/app/photo/[cle]/page.tsx
//
// La page que le CLIENT ouvre sur son propre téléphone en scannant le QR code
// de la tablette, ou en touchant le lien reçu par message (29/11/2026).
// Pas de session, pas de compte, rien de l'application : il choisit sa photo,
// la VOIT en grand, puis l'envoie.
//
// Une photo à la fois, avec aperçu avant l'envoi (essai du propriétaire,
// 29/11/2026 : le sélecteur « plusieurs photos » de l'iPhone en avait envoyé
// cinq d'un coup, dont de mauvaises). Pour en envoyer plusieurs, on recommence ;
// une photo envoyée par erreur se retire d'ici tant que le lien est ouvert.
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
type Envoyee = { id: number; apercu: string };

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

const BOUTON_PRINCIPAL =
  'flex min-h-16 w-full cursor-pointer items-center justify-center rounded-2xl bg-accent px-5 text-center text-lg font-semibold text-accent-texte';
const BOUTON_SECONDAIRE =
  'flex min-h-14 w-full cursor-pointer items-center justify-center rounded-2xl bg-segment-fond px-5 text-center text-base font-semibold text-ink';

export default function DepotPhotoClient() {
  const { cle } = useParams<{ cle: string }>();
  const [etat, setEtat] = useState<Etat | null>(null);
  const [ferme, setFerme] = useState<string | null>(null);
  /** La photo choisie, pas encore envoyée : montrée en grand pour que le client la confirme. */
  const [choisie, setChoisie] = useState<{ fichier: File; apercu: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [retrait, setRetrait] = useState<number | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [envoyees, setEnvoyees] = useState<Envoyee[]>([]);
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

  const choisir = (fichier: File | undefined) => {
    if (champ.current) champ.current.value = '';
    if (!fichier) return;
    setRefus(null);
    setChoisie((avant) => {
      if (avant) URL.revokeObjectURL(avant.apercu);
      return { fichier, apercu: URL.createObjectURL(fichier) };
    });
  };

  const envoyer = async () => {
    if (!choisie || envoi) return;
    setEnvoi(true);
    setRefus(null);
    try {
      const corps = new FormData();
      corps.append('image', await reduire(choisie.fichier), 'photo.jpg');
      const r = await lireReponse<Etat & { id: number }>(await fetch(adresse, { method: 'POST', body: corps }));
      if (!r.ok) {
        setRefus(r.message);
        if (r.code === 'ERR_LIEN_PHOTO_EXPIRE') setFerme(r.message);
        return;
      }
      setEtat({ recues: r.donnees.recues, max: r.donnees.max });
      setEnvoyees((liste) => [...liste, { id: r.donnees.id, apercu: choisie.apercu }]);
      setChoisie(null);
    } catch {
      const e = echecReseau();
      setRefus(e.ok ? 'La photo n’est pas partie. Réessayez, s’il vous plaît.' : e.message);
    } finally {
      setEnvoi(false);
    }
  };

  const retirer = async (photo: Envoyee) => {
    if (retrait !== null) return;
    setRetrait(photo.id);
    setRefus(null);
    try {
      const r = await lireReponse<Etat>(await fetch(`${adresse}?id=${photo.id}`, { method: 'DELETE' }));
      if (!r.ok) {
        setRefus(r.message);
        return;
      }
      setEtat(r.donnees);
      URL.revokeObjectURL(photo.apercu);
      setEnvoyees((liste) => liste.filter((p) => p.id !== photo.id));
    } catch {
      const e = echecReseau();
      setRefus(e.ok ? 'La photo n’a pas été retirée. Réessayez, s’il vous plaît.' : e.message);
    } finally {
      setRetrait(null);
    }
  };

  const plein = etat !== null && etat.recues >= etat.max;
  const peutChoisir = !ferme && !plein && etat !== null && !envoi;

  /** Le champ de fichier, caché dans son bouton. UNE photo : jamais de sélection multiple. */
  const selecteur = (libelle: string, classes: string) => (
    <label className={`${classes} ${peutChoisir ? '' : 'pointer-events-none opacity-60'}`}>
      {libelle}
      <input
        ref={champ}
        type="file"
        // Formats nommés : l'iPhone convertit alors lui-même ses photos HEIC en JPEG.
        accept="image/jpeg,image/png,image/webp"
        disabled={!peutChoisir}
        onChange={(e) => choisir(e.target.files?.[0])}
        className="sr-only"
      />
    </label>
  );

  return (
    <div className="flex min-h-[80dvh] flex-col">
      <p className="text-sm font-semibold uppercase tracking-wide text-ink-2">Pain Pâtisserie</p>
      <h1 className="mt-1 text-2xl font-semibold text-ink text-balance">Votre photo pour la commande</h1>

      {ferme && envoyees.length === 0 ? (
        <p role="alert" className="mt-6 rounded-2xl bg-alerte-doux p-4 text-base text-ink">
          {ferme}
        </p>
      ) : (
        <>
          {envoyees.length > 0 ? (
            <div role="status" className="mt-6 rounded-2xl bg-ok-doux p-4">
              <p className="text-lg font-semibold text-ink">
                ✓ {envoyees.length > 1 ? `${envoyees.length} photos bien reçues` : 'Photo bien reçue'}
              </p>
              <p className="mt-1 text-base text-ink-2">
                Le magasin {envoyees.length > 1 ? 'les' : 'la'} voit dans votre commande. Vous pouvez fermer cette page.
              </p>
              <ul className="mt-3 flex flex-wrap gap-3">
                {envoyees.map((photo) => (
                  <li key={photo.id} className="w-24">
                    {/* Aperçu local de la photo du client : pas une image du site. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.apercu} alt="Photo envoyée" className="h-24 w-24 rounded-xl object-cover" />
                    {ferme ? null : (
                      <button
                        type="button"
                        onClick={() => void retirer(photo)}
                        disabled={retrait !== null}
                        className="mt-1 min-h-11 w-full rounded-xl text-sm font-medium text-ink-2 underline underline-offset-2 disabled:opacity-50"
                      >
                        {retrait === photo.id ? 'Retrait…' : 'Retirer'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : choisie ? null : (
            <p className="mt-3 text-base text-ink-2">
              Choisissez la photo à imprimer sur votre gâteau. Vous la verrez avant de l’envoyer.
            </p>
          )}

          {refus ? (
            <p role="alert" className="mt-4 rounded-2xl bg-alerte-doux p-4 text-base text-ink">
              {refus}
            </p>
          ) : null}

          {choisie ? (
            <div className="mt-6">
              <p className="text-base font-semibold text-ink">C’est bien cette photo ?</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={choisie.apercu} alt="Photo choisie" className="mt-2 max-h-[45dvh] w-full rounded-2xl bg-surface object-contain" />
              <button type="button" onClick={() => void envoyer()} disabled={envoi} className={`mt-4 ${BOUTON_PRINCIPAL} disabled:opacity-60`}>
                {envoi ? 'Envoi en cours…' : 'Envoyer cette photo'}
              </button>
              <div className="mt-2">{selecteur('Choisir une autre photo', BOUTON_SECONDAIRE)}</div>
            </div>
          ) : ferme || plein ? null : (
            <div className="mt-6">
              {selecteur(
                etat === null ? 'Un instant…' : envoyees.length > 0 ? 'Envoyer une autre photo' : 'Choisir ma photo',
                envoyees.length > 0 ? BOUTON_SECONDAIRE : BOUTON_PRINCIPAL,
              )}
            </div>
          )}
        </>
      )}

      <p className="mt-auto pt-10 text-sm text-ink-2">
        Votre photo sert uniquement à préparer votre commande. Elle est effacée une semaine après le retrait.
      </p>
    </div>
  );
}
