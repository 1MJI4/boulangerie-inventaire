'use client';

// src/components/TicketCommande.tsx
//
// Le bon en rouleau 80 mm, pour une imprimante de caisse.
//
// Trois différences de fond avec l'A6 découpé :
//   • le rouleau est continu, donc un bon de trente lignes sort simplement
//     plus long — plus rien ne peut être tronqué ;
//   • l'imprimante coupe elle-même entre deux exemplaires, il n'y a plus de
//     massicot ;
//   • la largeur utile tombe à ~72 mm : tout passe en colonne unique, et la
//     zone de dessin (si demandée sur la commande) devient une bande haute
//     plutôt qu'un carré.
//
// Une contrainte propre au thermique : les grands aplats noirs chauffent la
// tête, ralentissent l'impression et l'usent. On n'en garde qu'un, la bande de
// destination, parce que c'est ce qui se lit à un mètre sur une porte.

import { formaterEuros, type Commande } from '@/lib/commandes';
import { Fragment } from 'react';
import { ADRESSE_QR, LIGNES_PIED_CLIENT, SITE_WEB } from '@/lib/coordonneesMagasin';
import { cheminSvgQr, matriceQr } from '@/lib/qrCode';

// Calculé une fois : l'adresse ne change pas d'un ticket à l'autre.
const QR = matriceQr(ADRESSE_QR);
const CHEMIN_QR = cheminSvgQr(QR);
import {
  LIBELLE_DESTINATION,
  MENTION_LIGNE_LIBRE,
  autresPostesDuBon,
  bandeauModification,
  consignesDeLigne,
  dateRetraitTicket,
  demandeAConfirmer,
  echeanceDuBon,
  estBonDeProduction,
  lignesDuBon,
  mentionHeureRetrait,
  zoneDessinImprimee,
  type Destination,
} from '@/lib/ticketCanvas';

export function Ticket({
  destination,
  commande,
  rang = 0,
}: {
  destination: Destination;
  commande: Commande;
  /** Position dans le rouleau : sert à donner sa propre longueur de page à
      chaque exemplaire (voir reglesPagesTicket). */
  rang?: number;
}) {
  const pourLeClient = destination === 'CLIENT';
  const reste = commande.totalCentimes - commande.acompteCentimes;
  const heure = mentionHeureRetrait(commande.retraitHeure);
  const avecKg = commande.lignes.some((l) => l.unite === 'kg');
  // Même règle que le ticket Star : une version modifiée le dit, pour qu'on jette l'ancien bon.
  const modification = bandeauModification(commande, destination);
  // R74 : bon de production — échéance du poste, autres postes, pas de montants.
  const production = estBonDeProduction(destination);
  const echeance = echeanceDuBon(commande, destination);
  const autresPostes = autresPostesDuBon(commande, destination);

  return (
    <div className={`ticket tk-p${rang}${avecKg ? ' tk-avec-kg' : ''}`}>
      <div className="tk-entete">
        <div className="tk-marque">PAin PAtisserie</div>
        <div className="tk-coord">
          Chaussée de Louvain 906 — 1140 Evere
          <br />
          +32 472 25 05 78
        </div>
      </div>

      <div className="tk-dest">{LIBELLE_DESTINATION[destination]}</div>

      {modification ? (
        <div className={modification.consigne ? 'tk-modifiee' : 'tk-version'}>
          <b>{modification.titre}</b>
          {modification.consigne ? <span>{modification.consigne}</span> : null}
        </div>
      ) : null}

      {/* Numéro en petit (19/10/2026) : toujours présent, la place va au retrait. */}
      <div className="tk-numero">
        Commande n° <b>{commande.numero}</b>
      </div>

      <div className="tk-meta">
        Prise le {formaterDate(commande.priseLe)}
        {!pourLeClient && commande.vendeur ? ` · ${commande.vendeur}` : ''}
      </div>

      {/* Champ vide : rien d'imprimé (propriétaire, 26/10/2026). */}
      {commande.client?.trim() ? (
        <div className="tk-champ">
          <span>Nom</span>
          <b>{commande.client}</b>
        </div>
      ) : null}
      {commande.telephone?.trim() ? (
        <div className="tk-champ">
          <span>Téléphone</span>
          <b>{commande.telephone}</b>
        </div>
      ) : null}

      <div className="tk-retrait">
        <span>Pour le</span>
        <b>{dateRetraitTicket(commande.retraitLe).longue}</b>
        {heure ? <i>{heure}</i> : null}
      </div>
      {echeance ? (
        <div className="tk-retrait">
          <b>{echeance}</b>
        </div>
      ) : null}
      {autresPostes ? <div className="tk-meta">{autresPostes}</div> : null}

      <div className="tk-titre">Produits commandés</div>
      {/* Écriture et photo à imprimer SOUS leur gâteau (lot 2, 28/10/2026). */}
      {lignesDuBon(commande, destination).map((ligne, index) => (
        <div className="tk-ligne" key={index}>
          {/* Prix par personne : pas de « N × », les parts sont dites dessous. */}
          <span className="q">{ligne.quantite}</span>
          <span className="n">
            {ligne.libelle}
            {ligne.complementLibelle ? ` ${ligne.complementLibelle}` : ''}
          </span>
          <span className="p">{ligne.prix}</span>
          {/* Consignes SOUS le produit, sur toute la largeur (propriétaire, 28/10/2026) :
              jamais coupées par la colonne des prix. Espaces conservés (« 2  5 »). */}
          <div className="c">
            {ligne.parts ? <b className="parts">{ligne.parts}</b> : null}
            {ligne.prixUnitaire ? <small>{ligne.prixUnitaire}</small> : null}
            {consignesDeLigne(ligne).map((consigne, k) => (
              <b key={k} className={consigne.grand ? 'grand' : undefined}>
                {consigne.texte}
              </b>
            ))}
            {ligne.aConfirmer ? <strong>{ligne.mentionAConfirmer ?? MENTION_LIGNE_LIBRE}</strong> : null}
          </div>
        </div>
      ))}

      {demandeAConfirmer(commande, destination) ? (
        <div className="tk-mention">
          <span>Demande inhabituelle</span>
          <b>À CONFIRMER — PRIX ET FAISABILITÉ</b>
        </div>
      ) : null}

      {commande.photoWhatsapp && !pourLeClient ? (
        <div className="tk-mention discret">
          <span>Modèle</span>
          <i>photo d’exemple sur WhatsApp — à réclamer au manager</i>
        </div>
      ) : null}

      {!pourLeClient && commande.remarques ? (
        <div className="tk-mention discret">
          <span>Remarques</span>
          <i>{commande.remarques}</i>
        </div>
      ) : null}

      {production ? null : (
        <div className="tk-montants">
          <div className="total">
            <span>Total</span>
            <b>{formaterEuros(commande.totalCentimes)}</b>
          </div>
          <div>
            <span>Acompte</span>
            <b>{formaterEuros(commande.acompteCentimes)}</b>
          </div>
          <div>
            <span>Restant dû</span>
            <b>{formaterEuros(Math.max(0, reste))}</b>
          </div>
        </div>
      )}

      {/* La zone libre : seulement si le vendeur l'a demandée sur la commande
          (21/10/2026), jamais sur l'exemplaire du client. Sans elle, le
          ticket s'arrête aux montants. */}
      {pourLeClient ? (
        <div className="tk-pied">
          À présenter au retrait
          <br />
          Merci de votre confiance
          {commande.modePaiement === 'virement' ? (
            <>
              <br />
              Communication du virement : {commande.numero}
            </>
          ) : null}
          <br />
          Scannez pour nous retrouver
          <svg
            role="img"
            aria-label={`QR code vers ${SITE_WEB}`}
            viewBox={`-4 -4 ${QR.length + 8} ${QR.length + 8}`}
            className="tk-qr"
            shapeRendering="crispEdges"
          >
            <path d={CHEMIN_QR} fill="#000" />
          </svg>
          {LIGNES_PIED_CLIENT.map((ligne) => (
            <Fragment key={ligne}>
              <br />
              {ligne}
            </Fragment>
          ))}
        </div>
      ) : zoneDessinImprimee(commande, destination) ? (
        <div className="tk-libre">
          <span>Zone libre — dessin, précisions</span>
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

/**
 * « size: 80mm auto » n'existe pas : la propriété accepte une longueur, deux,
 * ou un nom de format — pas un mélange. Le navigateur jette la déclaration
 * entière en silence et repart sur de l'A4, ce qui donne une bande de 80 mm
 * perdue sur le bord d'une page de 297 mm : le rouleau avance dans le vide
 * entre chaque exemplaire.
 *
 * On mesure donc chaque ticket une fois affiché et on lui fabrique sa propre
 * page nommée, à sa longueur exacte. Chrome et Edge (donc la tablette et le
 * poste du comptoir) gèrent les pages nommées ; ailleurs, le @page par défaut
 * ci-dessous prend le relais avec une longueur généreuse.
 */
export function reglesPagesTicket(hauteursMm: number[]): string {
  return hauteursMm
    .map((mm, rang) => {
      // 2 mm de marge : un arrondi au pixel près suffirait à déclencher une
      // deuxième page presque vide, soit un ticket coupé en deux.
      const hauteur = Math.max(60, Math.ceil(mm) + 2);
      return `@page tk${rang} { size: 80mm ${hauteur}mm; margin: 0 }\n.tk-p${rang} { page: tk${rang} }`;
    })
    .join('\n');
}

export const CSS_TICKET = `
@page { size: 80mm 297mm; margin: 0; }

.rouleau { display: flex; flex-direction: column; align-items: center; gap: 6mm; }

.ticket {
  width: 80mm; padding: 4mm; box-sizing: border-box; background: #fff; color: #000;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  break-after: page; page-break-after: always;
}
.ticket:last-child { break-after: auto; page-break-after: auto; }

.tk-entete { text-align: center; padding-bottom: 2mm; border-bottom: .4mm solid #000; }
.tk-marque { font-size: 15pt; font-weight: 700; letter-spacing: -.02em; }
.tk-coord { font-size: 7pt; line-height: 1.4; margin-top: .6mm; }

.tk-dest {
  background: #000; color: #fff; text-align: center; font-weight: 700;
  font-size: 13pt; letter-spacing: .2em; padding: 1.4mm 0; margin-top: 2mm;
}

.tk-modifiee { border: .8mm solid #000; margin-top: 2mm; padding: 1.4mm 2mm; text-align: center; }
.tk-modifiee b { display: block; font-size: 12pt; font-weight: 800; }
.tk-modifiee span { display: block; font-size: 10pt; font-weight: 700; }
.tk-version { text-align: center; font-size: 9pt; font-weight: 700; margin-top: 1.6mm; }
.tk-version b { font-weight: 700; }

.tk-numero { font-size: 9pt; margin-top: 2.5mm; }
.tk-numero b { font-weight: 700; }
.tk-meta { font-size: 7pt; margin-top: .4mm; }

.tk-champ { display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; border-bottom: .2mm dotted #000; padding: 1.2mm 0 .6mm; }
.tk-champ span { font-size: 7pt; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
.tk-champ b { font-size: 10pt; font-weight: 600; text-align: right; }

.tk-retrait { border: .6mm solid #000; margin-top: 2.5mm; padding: 1.6mm 2mm; text-align: center; }
.tk-retrait span { display: block; font-size: 7pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; }
.tk-retrait b { display: block; font-size: 13pt; font-weight: 700; line-height: 1.15; text-wrap: balance; }
.tk-retrait i { display: block; font-style: normal; font-size: 13pt; font-weight: 700; }

.tk-titre { font-size: 7pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; border-bottom: .4mm solid #000; padding-bottom: .6mm; margin-top: 3mm; }
.tk-ligne { display: grid; grid-template-columns: 11mm minmax(0, 1fr) 19mm; gap: 1mm; font-size: 11pt; padding: .8mm 0; align-items: baseline; border-bottom: .15mm dotted #999; }
.tk-avec-kg .tk-ligne { grid-template-columns: 18mm minmax(0, 1fr) 19mm; }
.tk-ligne .q { font-weight: 700; white-space: nowrap; }
.tk-ligne .n { overflow-wrap: break-word; }
.tk-ligne .c { grid-column: 1 / -1; padding-left: 1.5mm; }
.tk-ligne .c:empty { display: none; }
.tk-ligne .c b { display: block; font-size: 11pt; font-weight: 700; line-height: 1.25; white-space: pre-wrap; overflow-wrap: break-word; }
.tk-ligne .c b.parts { font-size: 12pt; }
.tk-ligne .c b.grand { font-size: 13pt; }
.tk-ligne .c small { display: block; font-size: 9pt; font-weight: 700; }
.tk-ligne .c strong { display: block; font-size: 9pt; font-weight: 700; text-transform: uppercase; }
.tk-ligne .p { text-align: right; white-space: nowrap; font-size: 10.5pt; font-variant-numeric: tabular-nums; }

.tk-mention { border: .4mm solid #000; padding: 1.2mm 1.6mm; margin-top: 1.6mm; }
.tk-mention.discret { border-style: dashed; border-width: .25mm; }
.tk-mention span { display: block; font-size: 6.5pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
.tk-mention b { display: block; font-size: 10pt; font-weight: 700; line-height: 1.2; }
.tk-mention i { display: block; font-style: normal; font-size: 8pt; line-height: 1.3; }

.tk-montants { border: .4mm solid #000; margin-top: 2.5mm; }
.tk-montants div { display: flex; justify-content: space-between; padding: 1mm 1.6mm; font-size: 8.5pt; border-bottom: .2mm solid #000; }
.tk-montants div:last-child { border-bottom: none; }
.tk-montants span { font-weight: 600; letter-spacing: .05em; text-transform: uppercase; }
.tk-montants b { font-size: 10pt; font-variant-numeric: tabular-nums; }
.tk-montants .total { background: #000; color: #fff; }

.tk-libre { border: .25mm dashed #000; margin-top: 2.5mm; height: 70mm; padding: 1.2mm; }
.tk-libre span { font-size: 6.5pt; letter-spacing: .12em; text-transform: uppercase; }

.tk-qr { display: block; width: 26mm; height: 26mm; margin: 1mm auto; }
.tk-pied { text-align: center; font-size: 7.5pt; line-height: 1.5; margin-top: 3mm; padding-top: 2mm; border-top: .2mm dotted #000; }

@media screen {
  .rouleau { padding: 4mm 0; }
  .ticket { box-shadow: 0 2px 18px rgba(0,0,0,.2); }
}
@media print {
  .ecran-seulement, header, nav, footer { display: none !important; }
  html, body, main { margin: 0 !important; padding: 0 !important; max-width: none !important; background: #fff !important; }
  .rouleau { display: block; gap: 0; padding: 0; }
  .ticket { box-shadow: none; }
}
`;
