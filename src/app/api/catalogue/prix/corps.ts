// src/app/api/catalogue/prix/corps.ts
//
// Lecture du corps du PATCH de /api/catalogue/prix (R81) : fonction pure, sans base
// ni réseau. Le prix arrive tel que tapé (« 2,50 ») et est converti par `prixTape`
// (partagé avec /api/catalogue/produits) : aucune arithmétique ici.
// Le prénom du gérant (`par`) est une identité déclarée par l'écran.

import type { Resultat } from '../../../../domaine/resultat.ts';
import { succes } from '../../../../domaine/resultat.ts';
import { signaler } from '../../../../domaine/messages.ts';
import { invalide, objet, par, prixTape, texte } from '../produits/corps.ts';

export type CommandePrix = { cleCatalogue: string; prixCentimes: number; par: string };

export function lirePatchPrix(corps: unknown): Resultat<CommandePrix> {
  const o = objet(corps);
  if (!o) return invalide('corps', 'modification');
  const cleCatalogue = texte(o.cleCatalogue);
  if (!cleCatalogue) return invalide('cleCatalogue', 'produit');
  const prixCentimes = prixTape(o.prix);
  if (prixCentimes === null) return signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prix' });
  const p = par(o);
  if (!p.ok) return p;
  return succes({ cleCatalogue, prixCentimes, par: p.donnees });
}
