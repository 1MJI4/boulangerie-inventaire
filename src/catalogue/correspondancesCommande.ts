// src/catalogue/correspondancesCommande.ts
//
// Table des correspondances « gâteau sur commande + taille → gâteau du comptoir »
// à utiliser pour REJOUER une commande côté serveur : liste du code + gâteaux
// ajoutés par le manager. Fonction injectable (lecture passée en paramètre) : aucun
// accès base ici, donc testable. Propriétaire : `catalogue-prix`.

import { clesCorrespondances, controlerCorrespondancesComptoir, type CorrespondanceComptoir, type FicheCorrespondance } from './correspondancesComptoir.ts';
import { ajoutesAuTarif, correspondancesAvecAjoutes, type GateauAjoute } from './produitsAjoutes.ts';

export type LireFicheCorrespondance = (cleCatalogue: string) => Promise<FicheCorrespondance | null>;

/**
 * - Aucune ligne ne touche une clé de la table (code + ajouts) : rien n'est lu, la
 *   table complète est rendue (aucune ligne n'en dépend).
 * - Sinon : on lit les fiches des gâteaux ajoutés pour ne garder que ceux qui
 *   existaient à la date de prise (`ajoutesAuTarif`) ; les entrées DU CODE sont
 *   contrôlées strictement comme avant ; une entrée ajoutée sans prix à cette date
 *   est écartée de la table, jamais cause de refus d'une commande ancienne.
 */
export async function correspondancesPourCommande(
  produitIds: readonly string[],
  tailles: readonly number[],
  ajoutes: readonly GateauAjoute[],
  lire: LireFicheCorrespondance,
): Promise<{ table: readonly CorrespondanceComptoir[]; erreurs: string[] }> {
  const complete = correspondancesAvecAjoutes(ajoutes);
  if (!produitIds.some((id) => clesCorrespondances(complete).includes(id))) return { table: complete, erreurs: [] };

  const lues = new Map<string, FicheCorrespondance | null>();
  const lireUneFois = async (cle: string) => {
    if (!lues.has(cle)) lues.set(cle, await lire(cle));
    return lues.get(cle) ?? null;
  };
  for (const g of ajoutes) {
    if (g.surCommande !== null) await lireUneFois(g.surCommande);
    for (const t of g.tailles) await lireUneFois(t.comptoir);
  }
  const table = correspondancesAvecAjoutes(ajoutesAuTarif(ajoutes, (cle) => lues.get(cle)?.prix != null));
  for (const cle of clesCorrespondances(table)) await lireUneFois(cle);
  return { table, erreurs: controlerCorrespondancesComptoir(table, (cle) => lues.get(cle) ?? null, tailles) };
}
