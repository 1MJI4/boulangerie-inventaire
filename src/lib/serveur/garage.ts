// src/lib/serveur/garage.ts
//
// R80 — « Fermez le garage » (propriétaire, 04/12/2026). AUCUNE règle ici : quand
// une demande est active et ce qu'elle dit sont dans src/domaine/garage.ts.

import { prisma } from '@/lib/prisma';
import { alerteGarageActive, type AlerteGarage } from '@/domaine/garage';

function vue(a: { id: number; creeLe: Date; vuLe: Date | null }): AlerteGarage {
  return { id: a.id, creeLe: a.creeLe.toISOString(), vuLe: a.vuLe ? a.vuLe.toISOString() : null };
}

export type EtatGarage = { active: AlerteGarage | null; derniere: AlerteGarage | null };

export async function lireGarage(instant: Date = new Date()): Promise<EtatGarage> {
  const ligne = await prisma.alerteGarage.findFirst({ orderBy: { id: 'desc' } });
  const derniere = ligne ? vue(ligne) : null;
  return { active: alerteGarageActive(derniere, instant) ? derniere : null, derniere };
}

/** Le manager a touché le bouton. Une demande déjà en cours n'est pas doublée. */
export async function demanderFermetureGarage(instant: Date = new Date()): Promise<EtatGarage> {
  const etat = await lireGarage(instant);
  if (etat.active) return etat;
  const creee = vue(await prisma.alerteGarage.create({ data: {} }));
  await prisma.alerteGarage.deleteMany({ where: { creeLe: { lt: new Date(instant.getTime() - 30 * 86_400_000) } } }).catch(() => {});
  return { active: creee, derniere: creee };
}

/** Un vendeur a touché « J'ai appuyé ». Déjà fait sur une autre tablette : sans effet. */
export async function confirmerGarage(id: number, instant: Date = new Date()): Promise<EtatGarage> {
  await prisma.alerteGarage.updateMany({ where: { id, vuLe: null }, data: { vuLe: instant } });
  return lireGarage(instant);
}
