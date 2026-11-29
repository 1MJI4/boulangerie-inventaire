// src/lib/inventaire/previsionsObligatoires.ts
// Produits du FOURNIL dont le manager doit TOUJOURS saisir la prévision
// (propriétaire, 29/11/2026) : la viennoiserie de la feuille pâtissier, plus les deux
// coques croquantes. Un champ laissé vide n'est pas un choix : « 0 » veut dire « pas
// aujourd'hui », vide veut dire « oublié ».
//
// DONNÉE EXPLICITE (nom exact de `Produit.nom`, liste d'INVENTAIRE — LOI 10 : vit ici, jamais dans src/catalogue), jamais
// déduite de la catégorie : Gosettes et Feuilletés restent facultatifs. Règle :
// `src/domaine/previsionsObligatoires.ts`. Aucun prix ici (LOI 1).

export const PREVISIONS_OBLIGATOIRES: readonly string[] = [
  'Croissant',
  'Couque au chocolat',
  'Couque au beurre',
  'Couque aux raisins',
  'Croissant au chocolat',
  'Croissant aux amandes',
  'Torsade',
  'Couque suisse longue',
  'Couque suisse ronde',
  'Huit',
  'Noix de pécan',
  'Maton fromage',
  'Coque croquant amandes cerise',
  'Coque croquant noisettes chocolat',
];
