'use client';

// src/app/commandes/[id]/imprimer/page.tsx
//
// Le bon actuel est un quart d'A4, soit de l'A6 : 105 × 148 mm. Les quatre
// exemplaires nécessaires tiennent donc exactement sur une feuille — une
// commande = une feuille, imprimée en quatre, coupée en deux fois.
//
// Tout est en noir et blanc pur : rendu identique sur n'importe quelle laser
// monochrome, pas de gris baveux, pas de cartouche couleur à acheter.

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Alerte, Bouton, Chargement, Puce } from '@/components/ui';
import { useEquipe } from '@/lib/vendeurs';
import { useMemoireLocale } from '@/lib/memoireLocale';
import { CSS_TICKET, Ticket, reglesPagesTicket } from '@/components/TicketCommande';
import { ApercuReseau } from '@/components/ApercuReseau';
import {
  LIBELLE_DESTINATION,
  MENTION_LIGNE_LIBRE,
  autresPostesDuBon,
  bandeauModification,
  consignesDeLigne,
  dateRetraitTicket,
  demandeAConfirmer,
  destinationsDeCommande,
  echeanceDuBon,
  estBonDeProduction,
  lignesDuBon,
  mentionHeureRetrait,
  zoneDessinImprimee,
  type Destination,
} from '@/lib/ticketCanvas';
import { depuisApi, messageConfirmation, type Commande, type CommandeApi, type ModePaiement } from '@/lib/commandes';
import { formaterEuros, mentionPaiementSurPlace, resteDu } from '@/domaine/argent';
import { formatDateLong } from '@/lib/dateProduction';
import { RappelChargement } from '@/components/rappels';
import { ListeSignalements } from '@/components/signalement';
import { echecReseau, lireReponse } from '@/components/commande/modele';
import type { Echec } from '@/domaine/resultat';

/** Un A4 porte quatre bons A6 ; au-delà (R74 : jusqu'à six papiers), une deuxième feuille. */
const BONS_PAR_FEUILLE = 4;
function parFeuilles(papiers: Destination[]): Destination[][] {
  const feuilles: Destination[][] = [];
  for (let i = 0; i < papiers.length; i += BONS_PAR_FEUILLE) feuilles.push(papiers.slice(i, i + BONS_PAR_FEUILLE));
  return feuilles;
}

/** L'imprimante Star d'abord ; les deux autres servent de secours (panne, autre poste). */
const OPTIONS_FORMAT = [
  { valeur: 'reseau', libelle: 'Imprimante Star', detail: 'Envoi direct à l’imprimante du magasin' },
  { valeur: 'ticket', libelle: 'Bon 80 mm', detail: 'Par l’impression du navigateur' },
  { valeur: 'a6', libelle: 'A4 découpé en 4', detail: 'Sur une imprimante de bureau' },
] as const;

export default function ImprimerCommande() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { vendeur } = useEquipe();
  const [commande, setCommande] = useState<Commande | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refus, setRefus] = useState<Echec | null>(null);
  const [copie, setCopie] = useState(false);
  const [deborde, setDeborde] = useState(false);
  // Les longueurs de page du rouleau, mesurées après affichage.
  const [pagesTicket, setPagesTicket] = useState('');
  // Le format vit sur l'appareil. Par défaut : l'imprimante Star (22/10/2026) ;
  // A4 et ticket navigateur restent en secours, rangés sous « ⋮ ». Clé « -v2 » :
  // les tablettes restées sur l'ancien défaut (A4) repartent sur la Star.
  const [format, setFormat, formatPret] = useMemoireLocale<'a6' | 'ticket' | 'reseau'>(
    'boulangerie:format-bon-v2',
    'reseau'
  );
  const [menuFormats, setMenuFormats] = useState(false);

  const charger = useCallback(async () => {
    try {
      const r = await lireReponse<CommandeApi>(await fetch(`/api/commandes?id=${params.id}`));
      if (r.ok) setCommande(depuisApi(r.donnees));
      else setErreur(r.message);
    } catch {
      const e = echecReseau();
      if (!e.ok) setErreur(e.message);
    }
  }, [params.id]);

  useEffect(() => {
    let annule = false;
    (async () => {
      await Promise.resolve();
      if (!annule) await charger();
    })();
    return () => {
      annule = true;
    };
  }, [charger]);

  // Le bon fait 148 mm : au-delà d'un certain nombre de lignes, le pied sort
  // de la feuille et l'imprimante coupe. On le mesure plutôt que de l'estimer,
  // parce que la hauteur dépend des mentions présentes.
  useEffect(() => {
    // Sur rouleau, rien ne peut déborder : le papier s'allonge.
    if (!commande || format !== 'a6') return;
    const mesurer = () => {
      const bon = document.querySelector('.bon');
      const pied = bon?.querySelector('.bon-pied');
      if (!bon || !pied) return;
      const trop = pied.getBoundingClientRect().bottom > bon.getBoundingClientRect().bottom + 1;
      setDeborde(trop);
    };
    const minuteur = setTimeout(mesurer, 120);
    window.addEventListener('resize', mesurer);
    return () => {
      clearTimeout(minuteur);
      window.removeEventListener('resize', mesurer);
    };
  }, [commande, format]);

  // Sur rouleau, chaque exemplaire doit sortir à sa propre longueur : celui du
  // client n'a jamais de zone de dessin, les exemplaires internes seulement
  // si elle a été demandée sur la commande (70 mm de plus). On mesure, puis on donne à chaque ticket sa page nommée.
  useEffect(() => {
    if (!commande || format !== 'ticket') return;
    const mesurer = () => {
      const tickets = Array.from(document.querySelectorAll<HTMLElement>('.ticket'));
      if (!tickets.length) return;
      // 1 mm = 96/25.4 px CSS, quel que soit le zoom de l'aperçu.
      const parMm = 96 / 25.4;
      const hauteurs = tickets.map((t) => t.getBoundingClientRect().height / parMm);
      setPagesTicket(reglesPagesTicket(hauteurs));
    };
    const minuteur = setTimeout(mesurer, 150);
    window.addEventListener('resize', mesurer);
    return () => {
      clearTimeout(minuteur);
      window.removeEventListener('resize', mesurer);
    };
  }, [commande, format]);

  const imprimer = async () => {
    // Le statut passe à « imprimée » : c'est ce qui éteint le rappel du soir.
    // Rien d'autre à cocher — sortir le feuillet suffit.
    setRefus(null);
    try {
      const r = await lireReponse(
        await fetch('/api/commandes', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: Number(params.id), action: 'impression', auteur: vendeur ?? 'comptoir' }),
        }),
      );
      if (!r.ok) {
        // Refus de la commande (audit 28/10/2026, 3.3) : on n'ouvre pas la fenêtre
        // d'impression, sinon un bon sort alors que la commande n'est pas « imprimée ».
        setRefus(r);
        return;
      }
    } catch {
      // Pas de connexion : le bon sort quand même (le client attend) ; le refus
      // affiché dit que rien n'a été enregistré, il faudra rouvrir ce bon plus tard.
      const e = echecReseau();
      if (!e.ok) setRefus(e);
    }
    window.print();
    void charger();
  };

  const copierConfirmation = async () => {
    if (!commande) return;
    const texte = messageConfirmation({
      numero: commande.numero,
      lignes: commande.lignes,
      retraitLe: commande.retraitLe,
      retraitHeure: commande.retraitHeure,
      totalCentimes: commande.totalCentimes,
      acompteCentimes: commande.acompteCentimes,
      // Une écriture par gâteau, lue sur les lignes (repli : écriture de la commande).
      texteGateau: commande.texteGateau,
      sansEcriture: commande.sansEcriture,
      photoImprimee: commande.photoImprimee,
      modePaiement: commande.modePaiement as ModePaiement,
    });
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(true);
      setTimeout(() => setCopie(false), 3000);
    } catch {
      setErreur('Copie impossible : sélectionnez le texte à la main.');
    }
  };

  if (erreur && !commande) return <Alerte>{erreur}</Alerte>;
  if (!commande)
    return (
      <>
        <Chargement libelle="Préparation du bon…" />
        <RappelChargement />
      </>
    );

  // En-tête commun à tous les formats : retour, titre, carte de la commande.
  const nomClient = commande.client?.trim() ? commande.client.trim() : 'Commande sans nom';
  const entete = (
    <>
      <div className="mb-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => router.push(`/commandes/${params.id}/modifier`)}
          className="inline-flex min-h-11 items-center whitespace-nowrap text-[17px] text-accent"
        >
          ‹&nbsp;Commande
        </button>
        <h1 className="truncate text-center text-base font-semibold text-ink sm:text-lg">
          Imprimer · n°&nbsp;{commande.numero}
        </h1>
        <span aria-hidden className="w-6 sm:w-20" />
      </div>

      <section aria-label="La commande" className="mb-4 rounded-2xl bg-surface p-4">
        <p className="text-sm font-semibold text-ok">✓ Commande enregistrée</p>
        <p className="mt-0.5 text-2xl font-bold tracking-tight text-ink">{nomClient}</p>
        <p className="mt-0.5 text-[15px] text-ink-2">
          <span className="first-letter:uppercase">{formatDateLong(commande.retraitLe.slice(0, 10))}</span>
          {mentionHeureRetrait(commande.retraitHeure) ? ` · ${mentionHeureRetrait(commande.retraitHeure)}` : ''}
        </p>
        <dl className="mt-3 border-t border-line pt-3 text-[15px]">
          <div className="flex justify-between">
            <dt className="text-ink-2">Total</dt>
            <dd className="chiffres font-semibold text-ink">{formaterEuros(commande.totalCentimes)}</dd>
          </div>
          <div className="mt-0.5 flex justify-between">
            <dt className="text-ink-2">Acompte reçu</dt>
            <dd className="chiffres font-semibold text-ok">{formaterEuros(commande.acompteCentimes)}</dd>
          </div>
          {resteDu(commande.totalCentimes, commande.acompteCentimes) > 0 ? (
            <div className="mt-0.5 flex justify-between">
              <dt className="text-ink-2">Reste à payer</dt>
              <dd className="chiffres font-semibold text-ink">
                {formaterEuros(resteDu(commande.totalCentimes, commande.acompteCentimes))}
              </dd>
            </div>
          ) : null}
          {mentionPaiementSurPlace(commande.totalCentimes, commande.acompteCentimes) ? (
            <p className="mt-2 rounded-md border border-line px-2 py-1 text-center text-[14px] font-semibold text-ink">
              {mentionPaiementSurPlace(commande.totalCentimes, commande.acompteCentimes)}
            </p>
          ) : null}
        </dl>
      </section>

      {erreur && format !== 'reseau' ? (
        <div className="mb-4">
          <Alerte>{erreur}</Alerte>
        </div>
      ) : null}
      {refus ? (
        <ListeSignalements
          className="mb-4"
          signalements={[refus]}
          autreSortiePour={() => (
            <Bouton onClick={() => router.push(`/commandes/${params.id}/modifier`)}>Ouvrir la commande</Bouton>
          )}
        />
      ) : null}
    </>
  );

  const boutonWhatsapp = (
    <Bouton onClick={() => void copierConfirmation()}>
      {copie ? 'Copié ✓' : 'Copier pour WhatsApp'}
    </Bouton>
  );

  // Secours : l'imprimante Star est la voie normale ; le papier n'est qu'un lien discret.
  const secours = (
    <button type="button" onClick={() => setMenuFormats(true)} className="inline-flex min-h-9 items-center text-accent">
      Imprimante en panne&nbsp;? Imprimer sur papier
    </button>
  );

  return (
    <>
      <style>{format === 'a6' ? CSS_IMPRESSION : CSS_TICKET}</style>
      {format === 'ticket' && pagesTicket ? <style>{pagesTicket}</style> : null}

      {!formatPret ? null : format === 'reseau' ? (
        <ApercuReseau
          commande={commande}
          onImprime={() => void charger()}
          haut={entete}
          whatsapp={boutonWhatsapp}
          secours={secours}
        />
      ) : (
        <div className="ecran-seulement mx-auto max-w-xl px-4">
          {entete}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Puce ton="attention">
              Format de secours&nbsp;: {OPTIONS_FORMAT.find((o) => o.valeur === format)?.libelle}
            </Puce>
            <Bouton variante="discret" onClick={() => setFormat('reseau')}>
              Revenir à l’imprimante Star
            </Bouton>
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <Bouton variante="principal" className="min-h-14 px-6 text-base" onClick={() => void imprimer()}>
              Imprimer
            </Bouton>
            {boutonWhatsapp}
          </div>
          <p className="mb-4 max-w-prose text-sm text-ink-2">
            {format === 'ticket'
              ? `${destinationsDeCommande(commande).length} bons de 80 mm à la suite. L’imprimante coupe entre chaque. Sur une vraie imprimante de caisse, réglez le format papier sur « rouleau 80 mm » et les marges sur « aucune ».`
              : 'Quatre bons A6 par feuille A4. Deux coups de massicot.'}
          </p>
          {deborde && format === 'a6' ? (
            <div className="mb-4">
              <Alerte ton="attention">
                Ce bon ne tient pas sur un A6&nbsp;: les dernières lignes seraient coupées. Regroupez des lignes ou
                faites deux commandes, puis imprimez, s’il vous plaît.
              </Alerte>
            </div>
          ) : null}
        </div>
      )}

      {/* Le choix du papier de secours : une feuille qui monte du bas. */}
      {menuFormats ? (
        <div className="sans-impression fixed inset-0 z-40 flex items-end justify-center bg-voile sm:items-center" onClick={() => setMenuFormats(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Imprimer sur papier"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-3xl"
          >
            <h2 className="mb-2 text-center text-lg font-semibold text-ink">Imprimer sur papier</h2>
            <ul className="overflow-hidden rounded-2xl bg-segment-fond">
              {OPTIONS_FORMAT.filter((o) => o.valeur !== 'reseau').map((option, rang) => (
                <li key={option.valeur} className={rang > 0 ? 'border-t border-line' : ''}>
                  <button
                    type="button"
                    onClick={() => {
                      setFormat(option.valeur);
                      setMenuFormats(false);
                    }}
                    className="flex min-h-14 w-full flex-col items-start justify-center px-4 py-2 text-left"
                  >
                    <span className="text-base font-medium text-ink">{option.libelle}</span>
                    <span className="text-sm text-ink-2">{option.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Bouton className="mt-3 w-full" onClick={() => setMenuFormats(false)}>
              Annuler
            </Bouton>
          </div>
        </div>
      ) : null}

      {!formatPret || format === 'reseau' ? null : format === 'ticket' ? (
        <div className="rouleau">
          {destinationsDeCommande(commande).map((destination, rang) => (
            <Ticket
              key={destination}
              rang={rang}
              destination={destination}
              commande={commande}
            />
          ))}
        </div>
      ) : (
        <div className="apercu">
          {/* R74 : les seuls papiers de cette commande, quatre par feuille. */}
          {parFeuilles(destinationsDeCommande(commande)).map((feuille, n) => (
            <div className="feuille" key={n}>
              {feuille.map((destination) => (
                <Bon key={destination} destination={destination} commande={commande} />
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* --------------------------------------------------------------- Un bon A6 */

function Bon({ destination, commande }: { destination: Destination; commande: Commande }) {
  const pourLeClient = destination === 'CLIENT';
  const nombreLignes = commande.lignes.length;
  const densite = nombreLignes > 16 ? ' tres-dense' : nombreLignes > 10 ? ' dense' : '';
  // « 0,750 kg » est plus large que « 12 × » : la colonne s'élargit pour tout le bon.
  const avecKg = commande.lignes.some((l) => l.unite === 'kg') ? ' avec-kg' : '';
  const reste = resteDu(commande.totalCentimes, commande.acompteCentimes);
  const surPlace = mentionPaiementSurPlace(commande.totalCentimes, commande.acompteCentimes);
  // Même règle que le ticket Star : une version modifiée le dit (audit 28/10/2026).
  const modification = bandeauModification(commande, destination);
  // R74 : bon de production — échéance du poste, autres postes, pas de montants.
  const production = estBonDeProduction(destination);
  const echeance = echeanceDuBon(commande, destination);
  const autresPostes = autresPostesDuBon(commande, destination);

  return (
    <div className={`bon${densite}${avecKg}`}>
      <div className="bon-bandeau">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="PAin PAtisserie" />
        <div className="bon-coord">
          +32 472 25 05 78
          <br />
          PAINPATISSERIE
        </div>
      </div>
      <div className="bon-dest">{LIBELLE_DESTINATION[destination]}</div>
      <div className="bon-adresse">Chaussée de Louvain 906 — 1140 Evere</div>

      {modification ? (
        <div className={modification.consigne ? 'bon-modifiee' : 'bon-version'}>
          <b>{modification.titre}</b>
          {modification.consigne ? <span> — {modification.consigne}</span> : null}
        </div>
      ) : null}

      <div className="bon-id">
        <div>
          <small>Commande n°</small>
          <b>{commande.numero}</b>
        </div>
        <div className="bon-prise">
          Prise le {formaterDate(commande.priseLe)}
          {!pourLeClient && commande.vendeur ? (
            <>
              <br />
              Vendeur : {commande.vendeur}
            </>
          ) : null}
        </div>
      </div>

      {/* Champ vide : rien d'imprimé, ni étiquette ni trait (propriétaire, 26/10/2026). */}
      {commande.client?.trim() || commande.telephone?.trim() ? (
        <div className="bon-grille2">
          {commande.client?.trim() ? (
            <div className="bon-champ">
              <span>Nom</span>
              <b>{commande.client}</b>
            </div>
          ) : null}
          {commande.telephone?.trim() ? (
            <div className="bon-champ">
              <span>Téléphone</span>
              <b>{commande.telephone}</b>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="bon-retrait">
        <span>Pour le</span>
        {/* « SAMEDI 24/10 » : jour en toutes lettres (domaine), forme courte faute de place en A6. */}
        <b>{dateRetraitTicket(commande.retraitLe).courte}</b>
        {mentionHeureRetrait(commande.retraitHeure) ? (
          <b className="chiffres">{mentionHeureRetrait(commande.retraitHeure)}</b>
        ) : null}
      </div>
      {echeance ? (
        <div className="bon-retrait">
          <b>{echeance}</b>
          {autresPostes ? <span>{autresPostes}</span> : null}
        </div>
      ) : autresPostes ? (
        <div className="bon-prise">{autresPostes}</div>
      ) : null}

      <div className="bon-produits">
        <div className="bon-soustitre">Produits commandés</div>
        {/* Même mise en forme que le ticket Star (formaterLigneTicket) : « 10 × » à la
            pièce, « 0,750 kg » sans « × », « 1 gâteau — 20 PARTS » par personne,
            consignes sous le produit sur toute la largeur (propriétaire, 28/10/2026). */}
        {/* Écriture et photo à imprimer SOUS leur gâteau (lot 2, 28/10/2026). */}
        {lignesDuBon(commande, destination).map((ligne, index) => (
          <div className="bon-ligne" key={index}>
            <span>{ligne.quantite}</span>
            <span>
              {ligne.libelle}
              {ligne.complementLibelle ? ` ${ligne.complementLibelle}` : ''}
            </span>
            <span>{ligne.prix}</span>
            <div className="bon-consignes">
              {ligne.parts ? (
                <b className="parts">
                  {ligne.parts}
                  {ligne.prixUnitaire ? <small> · {ligne.prixUnitaire}</small> : null}
                </b>
              ) : ligne.prixUnitaire ? (
                <small>{ligne.prixUnitaire}</small>
              ) : null}
              {consignesDeLigne(ligne).map((consigne, k) => (
                <b key={k}>{consigne.texte}</b>
              ))}
              {ligne.aConfirmer ? <b>{ligne.mentionAConfirmer ?? MENTION_LIGNE_LIBRE}</b> : null}
            </div>
          </div>
        ))}
        {/* A6 de taille fixe : le bloc reste comme espaceur ; l'intitulé n'apparaît
            que si la zone a été demandée sur la commande (21/10/2026), jamais côté client. */}
        <div className="bon-libre">{zoneDessinImprimee(commande, destination) ? 'Zone libre — dessin, précisions' : null}</div>
      </div>

      {demandeAConfirmer(commande, destination) ? (
        <div className="bon-mention">
          <span>Inhabituelle</span>
          <b>À CONFIRMER — PRIX ET FAISABILITÉ</b>
        </div>
      ) : null}

      {commande.photoWhatsapp && !pourLeClient ? (
        <div className="bon-mention pointille">
          <span>Modèle</span>
          <em>Photo d’exemple envoyée sur WhatsApp — à réclamer au manager</em>
        </div>
      ) : null}

      <div className="bon-pied">
        {/* Exemplaires internes sans remarque : ni étiquette « Remarques » ni lignes
            vides (propriétaire, 26/10/2026) ; le bloc vide garde la colonne des montants. */}
        {pourLeClient ? (
          <div className="bon-remarques">
            <span>À présenter au retrait</span>
            <i />
            <hr />
          </div>
        ) : commande.remarques?.trim() ? (
          <div className="bon-remarques">
            <span>Remarques</span>
            <i>{commande.remarques}</i>
          </div>
        ) : (
          <div className="bon-remarques" />
        )}
        {production ? null : (
          <div className="bon-montants">
            <div className="total">
              <span>Total</span>
              <b>{formaterEuros(commande.totalCentimes)}</b>
            </div>
            <div>
              <span>Acompte</span>
              <b>{formaterEuros(commande.acompteCentimes)}</b>
            </div>
            <div>
              <span>Restant</span>
              <b>{formaterEuros(reste)}</b>
            </div>
            {surPlace ? <div className="sur-place">{surPlace}</div> : null}
          </div>
        )}
      </div>

      {pourLeClient ? (
        <div className="bon-merci">
          Merci de votre confiance — une question ? +32 472 25 05 78
          {commande.modePaiement === 'virement' ? (
            <>
              <br />
              Communication du virement : {commande.numero}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function formaterDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/* ------------------------------------------------------------------- CSS */

const CSS_IMPRESSION = `
@page { size: A4 portrait; margin: 0; }

.feuille {
  width: 210mm; height: 297mm; background: #fff; color: #000; margin: 0 auto;
  display: grid; grid-template-columns: 105mm 105mm; grid-template-rows: 148.5mm 148.5mm;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  box-shadow: 0 2px 24px rgba(0,0,0,.18);
}
.bon {
  width: 105mm; height: 148.5mm; padding: 4.5mm 5mm 4mm;
  display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box;
  border-right: .2mm dashed #bbb; border-bottom: .2mm dashed #bbb; color: #000;
}
.bon:nth-child(2n) { border-right: none; }
.bon:nth-child(n+3) { border-bottom: none; }

.bon-bandeau { background:#000; color:#fff; display:flex; align-items:center; justify-content:space-between; padding:1.6mm 2.4mm; gap:2mm; }
.bon-bandeau img { height:7.4mm; width:auto; filter: brightness(0) invert(1); }
.bon-coord { font-size:5.4pt; line-height:1.35; text-align:right; }
.bon-dest { background:#000; color:#fff; font-weight:700; font-size:10pt; letter-spacing:.18em; padding:1.1mm 0; text-align:center; margin-top:.6mm; }
.bon-adresse { font-size:5.6pt; text-align:center; padding-top:.9mm; color:#333; }

.bon-id { display:flex; justify-content:space-between; align-items:flex-end; gap:2mm; margin-top:2mm; }
.bon-id small { display:block; font-size:5.4pt; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:#555; }
.bon-id b { font-size:11pt; font-weight:700; letter-spacing:-.01em; }
.bon-prise { font-size:6pt; color:#444; text-align:right; line-height:1.5; }

.bon-grille2 { display:grid; grid-template-columns:1fr 1fr; gap:0 3mm; margin-top:1.8mm; }
.bon-champ { border-bottom:.25mm solid #000; padding-bottom:.5mm; }
.bon-champ span { display:block; font-size:5.4pt; font-weight:600; letter-spacing:.12em; text-transform:uppercase; color:#555; }
.bon-champ b { display:block; font-size:8.5pt; font-weight:500; min-height:3.6mm; }

.bon-retrait { border:.5mm solid #000; margin-top:1.6mm; padding:1.4mm 2mm; display:flex; justify-content:space-between; align-items:baseline; gap:2mm; }
.bon-retrait span { font-size:5.6pt; font-weight:700; letter-spacing:.14em; text-transform:uppercase; }
.bon-retrait b { font-size:11pt; font-weight:700; }

/* Sans « min-height:auto », le bloc produits se laissait écraser et rognait
   les dernières lignes sans que rien ne le montre. C'est la zone libre qui
   doit céder la place, jamais un produit commandé. */
.bon-produits { flex:1 1 auto; display:flex; flex-direction:column; margin-top:2mm; }
.bon-soustitre { font-size:5.4pt; font-weight:700; letter-spacing:.14em; text-transform:uppercase; border-bottom:.25mm solid #000; padding-bottom:.5mm; margin-bottom:1mm; }
.bon-ligne { display:grid; grid-template-columns:9mm 1fr 13mm; gap:1mm; font-size:8pt; padding:.35mm 0; align-items:baseline; }
.bon-ligne > span:first-child { font-weight:700; white-space:nowrap; }
.bon.avec-kg .bon-ligne { grid-template-columns:13mm 1fr 13mm; }
.bon-ligne > span:nth-child(3) { text-align:right; white-space:nowrap; }
.bon-consignes { grid-column:1 / -1; padding-left:2mm; }
.bon-consignes:empty { display:none; }
.bon-consignes b { display:block; font-size:8pt; font-weight:700; line-height:1.25; white-space:pre-wrap; }
.bon-consignes b.parts { font-size:9pt; }
.bon-consignes small { font-size:7pt; font-weight:700; }

.bon-modifiee { border:.6mm solid #000; margin-top:1.2mm; padding:.8mm 1.6mm; text-align:center; font-size:8pt; }
.bon-modifiee b { font-weight:800; font-size:9pt; }
.bon-modifiee span { font-weight:700; }
.bon-version { text-align:center; font-size:6.5pt; font-weight:700; margin-top:.8mm; }
.bon-libre { flex:1 1 auto; min-height:0; font-size:5.2pt; color:#999; letter-spacing:.1em; text-transform:uppercase; padding-top:1mm; }

.bon-mention { display:flex; gap:2mm; align-items:baseline; margin-top:1mm; border:.25mm solid #000; padding:1mm 1.6mm; }
.bon-mention.pointille { border-style:dashed; }
.bon-mention span { font-size:5.4pt; font-weight:700; letter-spacing:.1em; text-transform:uppercase; white-space:nowrap; }
.bon-mention b { font-size:8pt; font-weight:700; }
.bon-mention em { font-size:7pt; font-style:normal; }

.bon-pied { display:grid; grid-template-columns:1fr 34mm; gap:2.5mm; margin-top:1.6mm; align-items:end; }
.bon-remarques span { font-size:5.4pt; font-weight:600; letter-spacing:.12em; text-transform:uppercase; color:#555; }
.bon-remarques i { display:block; font-style:normal; font-size:7pt; min-height:3mm; }
.bon-remarques hr { border:none; border-bottom:.2mm solid #999; margin:2.6mm 0 0; }
.bon-montants { border:.25mm solid #000; }
.bon-montants div { display:flex; justify-content:space-between; padding:.7mm 1.4mm; font-size:6.6pt; border-bottom:.2mm solid #000; }
.bon-montants div:last-child { border-bottom:none; }
.bon-montants span { font-weight:600; letter-spacing:.06em; text-transform:uppercase; }
.bon-montants b { font-size:7.6pt; }
.bon-montants .total { background:#000; color:#fff; }
.bon-montants .sur-place { justify-content:center; font-weight:700; font-size:6.4pt; letter-spacing:.04em; border-top:.4mm solid #000; }

.bon-merci { font-size:5.6pt; text-align:center; margin-top:1.4mm; color:#333; }

/* Au-delà d'une dizaine de lignes, le bon se resserre plutôt que de déborder. */
.bon.dense .bon-ligne { font-size:7pt; padding:.1mm 0; }
.bon.dense .bon-consignes b { font-size:7pt; }
.bon.dense .bon-champ b { font-size:7.5pt; min-height:3mm; }
.bon.dense .bon-retrait { padding:1mm 2mm; }
.bon.dense .bon-retrait b { font-size:10pt; }
.bon.tres-dense .bon-ligne { font-size:6pt; padding:0; line-height:1.25; }
.bon.tres-dense .bon-consignes b { font-size:6.5pt; }
.bon.tres-dense .bon-champ b { font-size:7pt; min-height:2.6mm; }
.bon.tres-dense .bon-mention { padding:.6mm 1.4mm; }
.bon.tres-dense .bon-mention b { font-size:7pt; }
.bon.tres-dense .bon-retrait { padding:.8mm 2mm; }
.bon.tres-dense .bon-retrait b { font-size:9.5pt; }

@media print {
  .ecran-seulement, header, nav, footer { display: none !important; }
  body { background: #fff !important; }
  /* Sans ça, le gabarit de l'application décale la feuille et l'imprimante
     sort une seconde page vide. */
  html, body, main { margin: 0 !important; padding: 0 !important; max-width: none !important; }
  .apercu { overflow: visible !important; }
  .feuille { box-shadow: none; margin: 0; zoom: 1 !important; }
  .bon { border-color: #ddd; }
}

/* L'aperçu à l'écran : la feuille fait 210 mm de large, on la réduit pour
   qu'elle tienne au lieu d'être coupée. */
@media screen {
  .apercu { overflow-x: auto; overscroll-behavior-x: contain; }
}
@media screen and (max-width: 1100px) { .feuille { zoom: 0.62; } }
@media screen and (max-width: 700px) { .feuille { zoom: 0.42; } }
`;
