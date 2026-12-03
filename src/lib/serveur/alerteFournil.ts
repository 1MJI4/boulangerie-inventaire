// src/lib/serveur/alerteFournil.ts
//
// R79 — « Fournil à modifier » (propriétaire, 03/12/2026). AUCUNE règle ici :
// quand l'alerte est due et ce qu'elle dit sont dans src/domaine/alerteFournil.ts,
// le lien commande → fournil dans src/catalogue/basesFournil.ts. Ce module lit ce
// que la commande demandait avant et après l'écriture, enregistre l'alerte et
// prévient le manager. Il ne fait JAMAIS échouer une commande.

import { prisma } from '@/lib/prisma';
import { journaliser } from '@/lib/journal';
import { maintenantBruxelles } from '@/lib/dateProduction';
import { BASES_FOURNIL } from '@/catalogue/basesFournil';
import { partCommandeeParBase, type LigneCommandee, type PartCommandee } from '@/domaine/commandesFournil';
import {
  alerteFournilDue,
  ecartsFournil,
  notifFournilAModifier,
  phraseAlerteFournil,
  relanceFournilDue,
  urlPrevisions,
  type EcartFournil,
} from '@/domaine/alerteFournil';
import { notifierManager } from '@/lib/serveur/notifications';

/** Ce qu'il faut savoir d'une commande, telle qu'elle est en base (avant ou après l'écriture). */
export type CommandePourFournil = {
  statut: string;
  retraitLe: Date;
  lignes: readonly {
    quantite: number;
    unite: string;
    gouts?: readonly string[] | null;
    produitCatalogue?: { cleCatalogue: string; nom: string } | null;
  }[];
};

function parts(c: CommandePourFournil | null): { journee: string; parts: PartCommandee[] } | null {
  if (!c) return null;
  const lignes: LigneCommandee[] = c.lignes.map((l) => ({
    cleCatalogue: l.produitCatalogue?.cleCatalogue ?? null,
    libelle: l.produitCatalogue?.nom ?? '',
    quantite: l.quantite,
    unite: l.unite === 'kg' ? 'kg' : 'piece',
    statutCommande: c.statut,
    gouts: l.gouts ?? [],
  }));
  return { journee: c.retraitLe.toISOString().slice(0, 10), parts: partCommandeeParBase(lignes, BASES_FOURNIL) };
}

/**
 * Après une commande créée (`avant` null), modifiée ou annulée : si elle change ce
 * que le fournil doit sortir et que l'alerte est due (domaine), l'enregistre et
 * prévient le manager. Un changement de jour de retrait compte pour les deux journées.
 */
export async function signalerFournil(
  commande: { id: number; numero: string },
  avant: CommandePourFournil | null,
  apres: CommandePourFournil,
  route: string,
  instant: Date = new Date(),
): Promise<void> {
  try {
    const maintenant = maintenantBruxelles(instant);
    const a = parts(avant);
    const b = parts(apres);
    const journees = [...new Set([a?.journee, b?.journee].filter((j): j is string => !!j))];
    for (const journee of journees) {
      if (!alerteFournilDue(maintenant, journee)) continue;
      const ecarts = ecartsFournil(a?.journee === journee ? a.parts : [], b?.journee === journee ? b.parts : []);
      if (ecarts.length === 0) continue;
      const alerte = await prisma.alerteFournil.create({
        data: { journee: new Date(`${journee}T00:00:00Z`), commandeId: commande.id, numero: commande.numero, ecarts },
        select: { id: true },
      });
      await notifierManager(notifFournilAModifier({ id: alerte.id, numero: commande.numero, journee, ecarts }, maintenant.date));
    }
  } catch (e) {
    journaliser({
      niveau: 'erreur',
      code: 'ERR_INATTENDUE',
      route,
      piste: `Alerte « Fournil à modifier » non envoyée pour la commande n° ${commande.numero} (commande enregistrée).`,
      detail: e,
    });
  }
}

export type VueAlerteFournil = {
  id: number;
  journee: string;
  numero: string;
  ecarts: EcartFournil[];
  /** « Commande n° … pour demain : + 30 Croissant. » */
  phrase: string;
  /** Prévisions de la journée concernée. */
  url: string;
  creeLe: string;
};

function lireEcarts(valeur: unknown): EcartFournil[] {
  if (!Array.isArray(valeur)) return [];
  return valeur.flatMap((e) => {
    const x = e as { fournil?: unknown; pieces?: unknown };
    return typeof x?.fournil === 'string' && Number.isSafeInteger(x.pieces) ? [{ fournil: x.fournil, pieces: x.pieces as number }] : [];
  });
}

/** Alertes pas encore traitées, d'aujourd'hui et après (`journee` : une seule journée). */
export async function listerAlertesFournil(journee?: string, instant: Date = new Date()): Promise<VueAlerteFournil[]> {
  const aujourdhui = maintenantBruxelles(instant).date;
  const alertes = await prisma.alerteFournil.findMany({
    where: {
      traiteeLe: null,
      journee: journee ? new Date(`${journee}T00:00:00Z`) : { gte: new Date(`${aujourdhui}T00:00:00Z`) },
    },
    orderBy: { creeLe: 'asc' },
    take: 50,
  });
  return alertes.map((a) => {
    const jour = a.journee.toISOString().slice(0, 10);
    const ecarts = lireEcarts(a.ecarts);
    return {
      id: a.id,
      journee: jour,
      numero: a.numero,
      ecarts,
      phrase: phraseAlerteFournil({ numero: a.numero, journee: jour, ecarts }, aujourdhui),
      url: urlPrevisions(jour),
      creeLe: a.creeLe.toISOString(),
    };
  });
}

/** « C'est corrigé » : les alertes citées passent « traitées », avec le prénom et l'heure. Rien n'est effacé. */
export async function traiterAlertesFournil(ids: readonly number[], par: string, instant: Date = new Date()): Promise<number> {
  const r = await prisma.alerteFournil.updateMany({
    where: { id: { in: [...ids] }, traiteeLe: null },
    data: { traiteeLe: instant, traiteePar: par || null },
  });
  return r.count;
}

/** Relance de 20h (appelée chaque minute par le serveur) et ménage des alertes de plus de 30 jours. */
export async function relancerAlertesFournil(instant: Date = new Date()): Promise<void> {
  const maintenant = maintenantBruxelles(instant);
  const ouvertes = await prisma.alerteFournil.findMany({
    where: { traiteeLe: null, relanceLe: null, creeLe: { gte: new Date(instant.getTime() - 24 * 3_600_000) } },
  });
  for (const a of ouvertes) {
    if (!relanceFournilDue({ creeA: maintenantBruxelles(a.creeLe), relanceLe: a.relanceLe, traiteeLe: a.traiteeLe }, maintenant)) continue;
    const journee = a.journee.toISOString().slice(0, 10);
    await notifierManager(notifFournilAModifier({ id: a.id, numero: a.numero, journee, ecarts: lireEcarts(a.ecarts) }, maintenant.date, true));
    await prisma.alerteFournil.update({ where: { id: a.id }, data: { relanceLe: instant } });
  }
  await prisma.alerteFournil.deleteMany({ where: { creeLe: { lt: new Date(instant.getTime() - 30 * 86_400_000) } } });
}
