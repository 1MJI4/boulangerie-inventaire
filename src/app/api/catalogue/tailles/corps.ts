// src/app/api/catalogue/tailles/corps.ts
//
// Lecture du corps du POST de /api/catalogue/tailles (R87) : fonction pure, sans base
// ni réseau. Objet strict : un champ inconnu est refusé (rien n'est ignoré en silence).
// Le prénom du gérant (`par`) est une identité déclarée par l'écran.

import type { Resultat } from '../../../../domaine/resultat.ts';
import { succes } from '../../../../domaine/resultat.ts';
import { invalide, objet, par, texte } from '../produits/corps.ts';

export type CommandeTaille = { cle: string; fermer: boolean; par: string };

const CHAMPS = new Set(['cle', 'fermer', 'par']);

export function lireCorpsTaille(brut: unknown): Resultat<CommandeTaille> {
  const o = objet(brut);
  if (!o) return invalide('corps', 'modification');
  if (Object.keys(o).some((k) => !CHAMPS.has(k))) return invalide('corps', 'modification');
  const cle = texte(o.cle);
  if (!cle) return invalide('cle', 'taille');
  if (typeof o.fermer !== 'boolean') return invalide('fermer', 'ouverture ou fermeture');
  const p = par(o);
  if (!p.ok) return p;
  return succes({ cle: cle.trim(), fermer: o.fermer, par: p.donnees });
}
