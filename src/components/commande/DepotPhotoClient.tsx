'use client';

// src/components/commande/DepotPhotoClient.tsx
//
// Photo du client reçue DANS la commande (propriétaire, 29/11/2026).
// Deux façons de la recevoir, un seul mécanisme :
//   - « QR code » : le client est au comptoir, il scanne l'écran de la tablette
//     (valable 30 minutes) ;
//   - « Lien à envoyer » : commande au téléphone ou par WhatsApp, la vendeuse
//     copie le lien et l'envoie (valable 48 heures).
// Les photos reçues s'affichent ici dès qu'elles arrivent ; un toucher les ouvre
// en grand (pour l'impression sur le gâteau) ou les retire.
//
// Pendant la prise de commande, la commande n'existe pas encore : le dépôt est
// signalé à l'écran (`onDepotCree`), qui le joint à l'envoi de la commande.
// Sur une commande enregistrée (`commandeId`), il est rattaché tout de suite.
// Aucune règle ici : durées et limites viennent du serveur (domaine).

import { useCallback, useEffect, useRef, useState } from 'react';
import { cheminSvgQr, matriceQr } from '@/lib/qrCode';
import { PHOTOS_CLIENT_ACTIVES } from '@/domaine/photosClient';
import { echecReseau, lireReponse } from './modele';

type Photo = { id: number; depotId: number; recueLe: string };
type Depot = { depotId: number; jeton: string; expireLe: string; max: number; base?: string | null; mode: 'comptoir' | 'lien' };

const CADRE_FENETRE =
  'fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-md border-0 bg-transparent p-0 text-ink backdrop:bg-voile';
const BOUTON = 'inline-flex min-h-12 items-center justify-center rounded-2xl px-4 text-base font-semibold';

function useFenetre(ouverte: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouverte && !d.open) d.showModal();
    if (!ouverte && d.open) d.close();
  }, [ouverte]);
  return ref;
}

const heureCourte = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
const jourEtHeure = (iso: string) =>
  new Date(iso).toLocaleString('fr-BE', { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

export function PhotosClient({
  commandeId,
  depots = [],
  onDepotCree,
  lectureSeule = false,
  titre,
  className = '',
}: {
  /** Titre du bloc (fiche de la commande) : avec lui, le bloc prend l'allure d'un groupe de la fiche. */
  titre?: string;
  /** Commande déjà enregistrée : les photos s'y rattachent tout de suite. */
  commandeId?: number;
  /** Dépôts ouverts pendant la prise de commande (pas encore rattachés). */
  depots?: readonly number[];
  onDepotCree?: (depotId: number) => void;
  /** Commande terminée : on regarde les photos, on n'en demande plus. */
  lectureSeule?: boolean;
  className?: string;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [depot, setDepot] = useState<Depot | null>(null);
  const [creation, setCreation] = useState<'comptoir' | 'lien' | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
  const [ouverte, setOuverte] = useState<Photo | null>(null);
  const [retrait, setRetrait] = useState(false);

  const cleDepots = depots.join(',');
  const charger = useCallback(async () => {
    if (commandeId === undefined && cleDepots === '') {
      setPhotos([]);
      return;
    }
    const requete = new URLSearchParams();
    if (cleDepots) requete.set('depots', cleDepots);
    if (commandeId !== undefined) requete.set('commandeId', String(commandeId));
    try {
      const r = await lireReponse<Photo[]>(await fetch(`/api/photos-client?${requete}`, { cache: 'no-store' }));
      if (r.ok) setPhotos(r.donnees);
    } catch {
      /* hors ligne : la liste reste ce qu'elle était */
    }
  }, [commandeId, cleDepots]);

  useEffect(() => {
    void charger();
  }, [charger]);

  // Tant que le QR ou le lien est à l'écran, la photo du client apparaît d'elle-même.
  useEffect(() => {
    if (!depot) return;
    const minuterie = window.setInterval(() => void charger(), 3000);
    return () => window.clearInterval(minuterie);
  }, [depot, charger]);

  const ouvrirDepot = async (mode: 'comptoir' | 'lien') => {
    if (creation) return;
    setCreation(mode);
    setRefus(null);
    setCopie(false);
    try {
      const r = await lireReponse<Omit<Depot, 'mode'>>(
        await fetch('/api/photos-client', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, ...(commandeId !== undefined ? { commandeId } : {}) }),
        }),
      );
      if (!r.ok) {
        setRefus(r.message);
        return;
      }
      onDepotCree?.(r.donnees.depotId);
      setDepot({ ...r.donnees, mode });
    } catch {
      const e = echecReseau();
      setRefus(e.ok ? null : `${e.message} Sans réseau, la photo ne peut pas être reçue ici.`);
    } finally {
      setCreation(null);
    }
  };

  // Adresse propre déclarée par le gérant (ADRESSE_PUBLIQUE), sinon celle de l'application.
  const lien = depot && typeof window !== 'undefined' ? `${depot.base || window.location.origin}/photo/${depot.jeton}` : '';
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(lien);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };
  const partager = async () => {
    try {
      await navigator.share({ text: `Pain Pâtisserie — envoyez la photo de votre commande ici : ${lien}` });
    } catch {
      /* partage refermé par la vendeuse : rien à dire */
    }
  };
  const peutPartager = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const retirer = async (photo: Photo) => {
    if (retrait) return;
    setRetrait(true);
    try {
      const r = await lireReponse<{ ok: boolean }>(
        await fetch('/api/photos-client', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: photo.id }),
        }),
      );
      if (r.ok || r.code === 'ERR_DONNEE_INTROUVABLE') {
        setPhotos((liste) => liste.filter((p) => p.id !== photo.id));
        setOuverte(null);
      } else setRefus(r.message);
    } catch {
      const e = echecReseau();
      setRefus(e.ok ? null : e.message);
    } finally {
      setRetrait(false);
    }
  };

  const refDepot = useFenetre(depot !== null);
  const refPhoto = useFenetre(ouverte !== null);
  const duDepot = depot ? photos.filter((p) => p.depotId === depot.depotId) : [];
  const matrice = depot && depot.mode === 'comptoir' && lien ? matriceQr(lien) : null;

  // En pause : plus de bouton pour demander une photo ; celles déjà reçues restent visibles (et retirables).
  const peutDemander = PHOTOS_CLIENT_ACTIVES && !lectureSeule;
  if (!peutDemander && photos.length === 0) return null;

  return (
    <div className={className}>
      {titre ? <h3 className="mb-1.5 px-4 text-sm font-semibold text-ink-2">{titre}</h3> : null}
      <div className={`flex flex-wrap items-center gap-2 ${titre ? 'rounded-2xl bg-surface p-3' : ''}`}>
        {photos.map((photo) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setOuverte(photo)}
            aria-label="Voir la photo du client en grand"
            className="overflow-hidden rounded-xl ring-1 ring-line"
          >
            {/* Servie par une route protégée (cookie de la tablette) : pas par l'optimiseur d'images. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/photos-client/${photo.id}?vignette=1`} alt="Photo du client" className="h-16 w-16 object-cover" />
          </button>
        ))}
        {!peutDemander ? null : (
          <>
            <button
              type="button"
              onClick={() => void ouvrirDepot('comptoir')}
              disabled={creation !== null}
              className={`${BOUTON} bg-segment-fond text-ink disabled:opacity-50`}
            >
              {creation === 'comptoir' ? 'Un instant…' : photos.length > 0 ? '＋ Autre photo (QR code)' : 'Photo du client · QR code'}
            </button>
            <button
              type="button"
              onClick={() => void ouvrirDepot('lien')}
              disabled={creation !== null}
              className={`${BOUTON} bg-segment-fond text-ink disabled:opacity-50`}
            >
              {creation === 'lien' ? 'Un instant…' : 'Lien à envoyer'}
            </button>
          </>
        )}
      </div>
      {refus && !depot && !ouverte ? (
        // À côté du bouton touché : le refus se lit là où l'on regarde.
        <p role="alert" className="mt-2 rounded-2xl bg-alerte-doux p-3 text-[15px] text-ink">
          {refus}
        </p>
      ) : null}

      <dialog ref={refDepot} aria-labelledby="depot-photo-titre" onClose={() => setDepot(null)} className={CADRE_FENETRE}>
        {depot ? (
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-surface p-5 shadow-xl">
            <h2 id="depot-photo-titre" className="text-xl font-semibold text-ink">
              {depot.mode === 'comptoir' ? 'Photo du client' : 'Lien à envoyer au client'}
            </h2>
            {matrice ? (
              <>
                <p className="mt-1 text-base text-ink-2">
                  Le client ouvre l’appareil photo de son téléphone, vise ce code et choisit sa photo.
                </p>
                {/* Fond blanc et marge : un QR se lit mal sur fond sombre. */}
                <div className="mx-auto mt-4 w-full max-w-64 rounded-2xl bg-white p-4">
                  <svg viewBox={`0 0 ${matrice.length} ${matrice.length}`} role="img" aria-label="QR code à scanner par le client" className="h-auto w-full" shapeRendering="crispEdges">
                    <path d={cheminSvgQr(matrice)} fill="#000000" />
                  </svg>
                </div>
                <p className="mt-3 text-center text-sm text-ink-2">Valable jusqu’à {heureCourte(depot.expireLe)}.</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-base text-ink-2">
                  Envoyez ce lien au client (WhatsApp, SMS). Il y dépose sa photo ; elle arrive dans la commande.
                </p>
                <p className="mt-3 break-all rounded-2xl bg-segment-fond p-3 text-sm text-ink">{lien}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void copier()} className={`${BOUTON} flex-1 bg-accent text-accent-texte`}>
                    {copie ? '✓ Lien copié' : 'Copier le lien'}
                  </button>
                  {peutPartager ? (
                    <button type="button" onClick={() => void partager()} className={`${BOUTON} flex-1 bg-segment-fond text-ink`}>
                      Partager…
                    </button>
                  ) : null}
                </div>
                <p className="mt-3 text-sm text-ink-2">Valable jusqu’à {jourEtHeure(depot.expireLe)}.</p>
              </>
            )}

            <div role="status" className="mt-4 rounded-2xl bg-surface-2 p-3">
              {duDepot.length === 0 ? (
                <p className="text-[15px] text-ink-2">
                  {depot.mode === 'comptoir' ? 'En attente de la photo…' : 'La photo apparaîtra dans la commande dès que le client l’envoie.'}
                </p>
              ) : (
                <>
                  <p className="text-base font-semibold text-ink">
                    ✓ {duDepot.length > 1 ? `${duDepot.length} photos reçues` : 'Photo reçue'}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {duDepot.map((photo) => (
                      <li key={photo.id}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/photos-client/${photo.id}?vignette=1`} alt="Photo reçue" className="h-24 w-24 rounded-xl object-cover" />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            <button type="button" onClick={() => setDepot(null)} className={`mt-4 w-full ${BOUTON} ${duDepot.length > 0 ? 'bg-accent text-accent-texte' : 'bg-segment-fond text-ink'}`}>
              {duDepot.length > 0 ? 'Terminé' : 'Fermer'}
            </button>
          </div>
        ) : null}
      </dialog>

      <dialog
        ref={refPhoto}
        aria-label="Photo du client"
        onClose={() => setOuverte(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className={CADRE_FENETRE}
      >
        {ouverte ? (
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-surface p-4 shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/photos-client/${ouverte.id}`} alt="Photo du client" className="max-h-[60dvh] w-full rounded-2xl object-contain" />
            {refus ? (
              <p role="alert" className="mt-2 rounded-2xl bg-alerte-doux p-3 text-[15px] text-ink">
                {refus}
              </p>
            ) : null}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a href={`/api/photos-client/${ouverte.id}`} target="_blank" rel="noreferrer" className={`${BOUTON} bg-accent text-accent-texte`}>
                Ouvrir en grand
              </a>
              <a href={`/api/photos-client/${ouverte.id}?telecharger=1`} className={`${BOUTON} bg-segment-fond text-ink`}>
                Télécharger
              </a>
              {lectureSeule ? null : (
                <button type="button" onClick={() => void retirer(ouverte)} disabled={retrait} className={`${BOUTON} bg-segment-fond text-bloquant disabled:opacity-50`}>
                  {retrait ? 'Retrait…' : 'Retirer la photo'}
                </button>
              )}
              <button type="button" onClick={() => setOuverte(null)} className={`${BOUTON} bg-segment-fond text-ink ${lectureSeule ? 'col-span-2' : ''}`}>
                Fermer
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
