// src/app/api/assistant/route.ts
//
// Assistant du manager (12/12/2026, conception docs/superpowers/specs/
// 2026-12-11-assistant-manager-design.md §7.5 et §8.1). L'IA n'a AUCUN droit
// d'écriture : cette route rend des fiches ; l'enregistrement d'un brouillon
// passe toujours par le formulaire et POST /api/brouillons, inchangés.
// Propriétaires : `securite` (droits), `base-donnees` (table DemandeAssistant).
// Droits : src/lib/auth/matrice.ts.
//
// GET   : { disponible } — vrai seulement sur l'appareil du manager, si le serveur
//         est configuré. Une tablette de vendeur reçoit false, rien d'autre.
// POST  : une demande. Jeton `manager` exigé (`appareilManagerActif`) : une
//         élévation gérant de 30 min ne suffit pas. Puis configuration, corps,
//         catalogue du jour et clés de `precedente`, réservation de la ligne
//         (plafond), harnais, ligne complétée (échecs compris), purge.
//         200 { ok, demandeId, fiches, proposition, reglage } (l'un des deux, ou aucun, est null) ; échec du harnais : 503
//         ERR_ASSISTANT_INDISPONIBLE avec demandeId. Toute exception : 503
//         ERR_ASSISTANT_INDISPONIBLE, jamais une trace.
//         Mode contrôle { controle: true, proposition | reglage, demandePrecedente } : la fiche
//         modifiée à l'écran est revérifiée (mêmes règles, même forme de réponse) SANS
//         IA, sans ligne en base, sans plafond.
// PATCH : la suite donnée à une demande (issue, champs corrigés) → { ok: true }.
//
// Aucune donnée client (texte collé, images, nom, téléphone…) n'est journalisée
// ni enregistrée : seul le résumé de `resumerBrouillon` va en base.

import { NextResponse } from 'next/server';
import { signaler } from '@/domaine/messages';
import type { Echec } from '@/domaine/resultat';
import { creerFournisseur } from '@/assistant/fournisseurs';
import { appareilManagerActif, exigerRole, reponseEchec } from '@/lib/auth/garde';
import { statutHttp } from '@/lib/erreurBase';
import {
  assistantDisponible,
  configurationAssistant,
  controlerDemande,
  executerDemande,
  journaliserEchec,
  journaliserException,
  noterIssue,
  observerFournisseur,
  purgerAnciennesDemandes,
} from '@/lib/serveur/assistant';
import { estCorpsControle, estCorpsControleReglage, lireCorpsControle, lireCorpsControleReglage, lireCorpsDemande, lireCorpsIssue } from './corps';
import { refuserSiPasManager } from './gardeManager';

const SANS_CACHE = { 'Cache-Control': 'no-store' };

function refus(echec: Echec, enPlus: Record<string, unknown> = {}): Response {
  return reponseEchec(echec, statutHttp(echec), enPlus);
}

function indisponible(enPlus: Record<string, unknown> = {}): Response {
  return refus(signaler('ERR_ASSISTANT_INDISPONIBLE', {}), enPlus);
}

/** Corps JSON, ou undefined s'il est illisible (refusé ensuite par `corps.ts`). */
async function lireJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export async function GET(request: Request) {
  const garde = exigerRole(request, 'tablette', 'voir si l’assistant est disponible');
  if (!garde.ok) return garde.reponse;
  // Une tablette de vendeur n'apprend rien : false, sans refus.
  const disponible = assistantDisponible(appareilManagerActif(request, garde.tablette), configurationAssistant());
  return NextResponse.json({ disponible }, { headers: SANS_CACHE });
}

export async function POST(request: Request) {
  const garde = exigerRole(request, 'tablette', 'demander à l’assistant');
  if (!garde.ok) return garde.reponse;
  const route = 'POST /api/assistant';
  const reserve = refuserSiPasManager(request, garde.tablette);
  if (reserve) return reserve;
  const appareil = garde.acces.appareil;

  // Mode « contrôle » : la fiche modifiée à l'écran est revérifiée par le domaine, SANS appeler
  // l'IA, sans compter une demande, sans rien enregistrer (ni nom, ni téléphone, ni journal).
  const brut = await lireJson(request);
  if (estCorpsControle(brut)) {
    try {
      const controle = estCorpsControleReglage(brut) ? lireCorpsControleReglage(brut) : lireCorpsControle(brut);
      if (!controle.ok) return refus(controle);
      const issue = await controlerDemande({ corps: controle.donnees, maintenant: new Date(), route: `${route} (contrôle)` });
      if (issue.type === 'refus') return refus(issue.echec);
      return NextResponse.json(
        { ok: true, demandeId: issue.demandeId, fiches: issue.fiches, proposition: issue.proposition, reglage: issue.reglage },
        { headers: SANS_CACHE },
      );
    } catch (e) {
      journaliserException(`${route} (contrôle)`, appareil, e);
      return indisponible();
    }
  }

  const config = configurationAssistant();
  if (config === null) return indisponible();

  try {
    const corps = lireCorpsDemande(brut);
    if (!corps.ok) return refus(corps);

    const maintenant = new Date();
    const { fournisseur, observation } = observerFournisseur(creerFournisseur(config));
    // Catalogue du jour, clés de la proposition précédente, réservation (plafond),
    // harnais, ligne complétée : src/lib/serveur/assistant.ts.
    const issue = await executerDemande({ appareil, corps: corps.donnees, config, maintenant, route, fournisseur });
    if (issue.type === 'refus') return refus(issue.echec);
    const { demandeId, reponse } = issue;

    // Ménage des demandes de plus de 6 mois : sans attendre, erreurs avalées et notées.
    purgerAnciennesDemandes(maintenant).catch((e: unknown) => journaliserException(`${route} (purge)`, appareil, e));

    if (!reponse.ok) {
      journaliserEchec({ route, appareil, config, tours: reponse.tours, observation: observation() });
      return refus(reponse.echec, { demandeId });
    }
    return NextResponse.json(
      { ok: true, demandeId, fiches: reponse.fiches, proposition: reponse.proposition, reglage: reponse.reglage },
      { headers: SANS_CACHE },
    );
  } catch (e) {
    journaliserException(route, appareil, e);
    return indisponible();
  }
}

export async function PATCH(request: Request) {
  const garde = exigerRole(request, 'tablette', 'noter la suite d’une demande');
  if (!garde.ok) return garde.reponse;
  const route = 'PATCH /api/assistant';
  const reserve = refuserSiPasManager(request, garde.tablette);
  if (reserve) return reserve;

  try {
    const corps = lireCorpsIssue(await lireJson(request));
    if (!corps.ok) return refus(corps);
    // Rien changé (autre appareil, issue déjà notée) : l'écran n'a pas à le savoir.
    await noterIssue(garde.acces.appareil, corps.donnees);
    return NextResponse.json({ ok: true }, { headers: SANS_CACHE });
  } catch (e) {
    journaliserException(route, garde.acces.appareil, e);
    return indisponible();
  }
}

export const dynamic = 'force-dynamic';
