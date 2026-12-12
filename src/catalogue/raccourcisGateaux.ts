// src/catalogue/raccourcisGateaux.ts
//
// Gâteaux du comptoir en ACCÈS DIRECT sur l'écran de commande (décision du
// propriétaire du 19/11/2026, après un essai en magasin) : « Matadi, Fraisier,
// Bavarois fruits de la passion, Croûte fraises… accessibles rapidement », sans
// passer par « Bavarois » puis le goût.
// Propriétaire de la donnée : `catalogue-prix`.
//
// Ce sont des RACCOURCIS, pas des produits : aucun identifiant nouveau, aucun
// prix ici (LOI 1). DONNÉE EXPLICITE, jamais déduite du nom (LOI 6) :
//   - `surCommande` : la tuile ouvre ce gâteau sur commande avec ce goût déjà
//     choisi. Le prix suit R60 (correspondancesComptoir.ts) : gâteau du comptoir
//     jusqu'à 8 parts, prix par personne au-dessus ;
//   - `comptoir` : le gâteau n'a pas de prix par personne (croûtes). La tuile
//     regroupe ses tailles du comptoir, rien au-dessus.
// Libellés : ceux du tarif, à la lettre (LOI 5) — « Croûte » + « framboises ».
//
// Contrôlée par src/components/commande/raccourcisGateaux.test.ts sur le vrai
// catalogue.

export type RaccourciGateau =
  | {
      cle: string;
      libelle: string;
      type: 'surCommande';
      surCommande: string;
      gout: string;
      /**
       * Le même gâteau en INDIVIDUEL, quand il existe vraiment au tarif (rayon
       * « Individuelle ») — propriétaire, 12/12/2026 : un bouton « Indiv. » sous la
       * tuile, comme pour les bûches. Clé du produit du comptoir, à son prix du
       * tarif. Absent : pas d'individuel au tarif (Fraisier…),
       * donc pas de bouton. Jamais déduit du nom.
       */
      individuelle?: string;
    }
  | {
      cle: string;
      libelle: string;
      type: 'comptoir';
      /**
       * Goût posé sur le gâteau quand on touche une taille (bûches, 12/12/2026).
       * Avec un goût, la tuile s'affiche dans le rayon de SES produits.
       */
      gout?: string;
      /** `libelle` : texte du bouton (le parfum) quand la taille ne suffit pas à choisir ; absent → « 6P ». */
      tailles: readonly { parts: number; comptoir: string; libelle?: string }[];
    };

const BAVAROIS = 'gateaux-sur-commande/bavarois';

const TAILLES_BUCHE = [
  { parts: 1, comptoir: 'special-fin-dannee/buchette', libelle: 'Indiv.' },
  { parts: 4, comptoir: 'special-fin-dannee/buches-4p' },
  { parts: 6, comptoir: 'special-fin-dannee/buches-6p' },
  { parts: 8, comptoir: 'special-fin-dannee/buches-8p' },
  { parts: 10, comptoir: 'special-fin-dannee/buches-10p' },
] as const;

export const RACCOURCIS_GATEAUX: readonly RaccourciGateau[] = [
  { cle: 'fraisier', libelle: 'Fraisier', type: 'surCommande', surCommande: BAVAROIS, gout: 'Fraisier' },
  { cle: 'matadi-chocolat', libelle: 'Matadi chocolat', type: 'surCommande', surCommande: BAVAROIS, gout: 'Matadi chocolat', individuelle: 'individuelle/matadi-chocolat' },
  { cle: 'mousse-chocolat', libelle: 'Mousse chocolat', type: 'surCommande', surCommande: BAVAROIS, gout: 'Mousse chocolat', individuelle: 'individuelle/mousse-chocolat' },
  { cle: 'foret-noire', libelle: 'Forêt noire', type: 'surCommande', surCommande: BAVAROIS, gout: 'Forêt noire', individuelle: 'individuelle/foret-noire' },
  { cle: 'bavarois-framboise', libelle: 'Bavarois framboise', type: 'surCommande', surCommande: BAVAROIS, gout: 'Framboise', individuelle: 'individuelle/bavarois-framboise' },
  {
    cle: 'bavarois-fruits-de-la-passion',
    libelle: 'Bavarois fruits de la passion',
    type: 'surCommande',
    surCommande: BAVAROIS,
    gout: 'Fruits de la passion',
    individuelle: 'individuelle/bavarois-fruits-de-la-passion',
  },
  { cle: 'bavarois-mangue', libelle: 'Bavarois mangue', type: 'surCommande', surCommande: BAVAROIS, gout: 'Mangue' },
  // Sans ligne propre au tarif : au prix du Bavarois (propriétaire, 19/11/2026).
  { cle: 'bavarois-fraise', libelle: 'Bavarois fraise', type: 'surCommande', surCommande: BAVAROIS, gout: 'Fraise' },
  { cle: 'bavarois-chocolat-au-lait-praline', libelle: 'Bavarois chocolat au lait praliné', type: 'surCommande', surCommande: BAVAROIS, gout: 'Chocolat au lait praliné' },
  { cle: 'fleur-caramel-chocolat', libelle: 'Fleur caramel chocolat', type: 'surCommande', surCommande: BAVAROIS, gout: 'Fleur caramel chocolat', individuelle: 'individuelle/fleur-caramel-chocolat' },
  {
    cle: 'croute-fraises',
    libelle: 'Croûte Fraises',
    type: 'comptoir',
    tailles: [
      { parts: 6, comptoir: 'gateaux-et-tartes/croute/fraises-6p' },
      { parts: 8, comptoir: 'gateaux-et-tartes/croute/fraises-8p' },
      { parts: 10, comptoir: 'gateaux-et-tartes/croute/fraises-10p' },
    ],
  },
  {
    cle: 'croute-framboises',
    libelle: 'Croûte framboises',
    type: 'comptoir',
    tailles: [
      { parts: 6, comptoir: 'gateaux-et-tartes/croute/framboises-6p' },
      { parts: 8, comptoir: 'gateaux-et-tartes/croute/framboises-8p' },
      { parts: 10, comptoir: 'gateaux-et-tartes/croute/framboises-10p' },
    ],
  },
  {
    cle: 'croute-fruits',
    libelle: 'Croûte Fruits',
    type: 'comptoir',
    tailles: [
      { parts: 6, comptoir: 'gateaux-et-tartes/croute/fruits-6p' },
      { parts: 8, comptoir: 'gateaux-et-tartes/croute/fruits-8p' },
      { parts: 10, comptoir: 'gateaux-et-tartes/croute/fruits-10p' },
    ],
  },
  // Autres gâteaux du rayon « Gâteaux et tartes » qui n'ont qu'UNE taille au
  // comptoir (propriétaire, 19/11/2026) : la tuile porte un bouton par parfum.
  {
    cle: 'tarte-6p',
    libelle: 'Tarte 6P',
    type: 'comptoir',
    tailles: [
      { parts: 6, libelle: 'riz', comptoir: 'gateaux-et-tartes/tarte/riz-6p' },
      { parts: 6, libelle: 'fromage', comptoir: 'gateaux-et-tartes/tarte/fromage-6p' },
      { parts: 6, libelle: 'pommes', comptoir: 'gateaux-et-tartes/tarte/pommes-6p' },
      { parts: 6, libelle: 'frangipane poires cerises', comptoir: 'gateaux-et-tartes/tarte/frangipane-poires-cerises-6p' },
      { parts: 6, libelle: 'abricots', comptoir: 'gateaux-et-tartes/tarte/abricots-6p' },
      { parts: 6, libelle: 'cerises', comptoir: 'gateaux-et-tartes/tarte/cerises-6p' },
      { parts: 6, libelle: 'Moelleux', comptoir: 'gateaux-et-tartes/tarte/moelleux-6p' },
    ],
  },
  {
    cle: 'entremet-8p',
    libelle: 'Entremet 8P',
    type: 'comptoir',
    tailles: [
      { parts: 8, libelle: 'Noisette chocolat', comptoir: 'gateaux-et-tartes/entremet-8p/noisette-chocolat' },
      { parts: 8, libelle: 'Framboise', comptoir: 'gateaux-et-tartes/entremet-8p/framboise' },
      { parts: 8, libelle: 'Passion', comptoir: 'gateaux-et-tartes/entremet-8p/passion' },
      { parts: 8, libelle: 'Vanille', comptoir: 'gateaux-et-tartes/entremet-8p/vanille' },
    ],
  },
  {
    cle: 'trompe-loeil-xxl-4p',
    libelle: "Trompe l'oeil XXL 4P",
    type: 'comptoir',
    tailles: [{ parts: 4, comptoir: 'gateaux-et-tartes/trompe-loeil-xxl-4p' }],
  },
  // Bûches de fin d'année (propriétaire, 12/12/2026) : une tuile par bûche, avec
  // l'individuelle (Bûchette) et les tailles du tarif. Libellés de tuile : ceux du
  // propriétaire ; `gout` : le mot de goutsSurCommande.ts (GOUTS_BUCHES_EN_TETE).
  { cle: 'buche-passion-exotique', libelle: 'Bûche passion exotique', type: 'comptoir', gout: 'Passion exotique', tailles: TAILLES_BUCHE },
  { cle: 'buche-framboise', libelle: 'Bûche framboise', type: 'comptoir', gout: 'Framboise', tailles: TAILLES_BUCHE },
  { cle: 'buche-beurre-moka', libelle: 'Bûche beurre moka', type: 'comptoir', gout: 'Crème au beurre moka', tailles: TAILLES_BUCHE },
  { cle: 'buche-beurre-choco', libelle: 'Bûche beurre choco', type: 'comptoir', gout: 'Crème au beurre chocolat', tailles: TAILLES_BUCHE },
  { cle: 'buche-mousse-chocolat', libelle: 'Bûche mousse chocolat', type: 'comptoir', gout: 'Mousse au chocolat', tailles: TAILLES_BUCHE },
  { cle: 'buche-creme-fruitee', libelle: 'Bûche crème fruitée', type: 'comptoir', gout: 'Crème fruitée', tailles: TAILLES_BUCHE },
  { cle: 'buche-speculos', libelle: 'Bûche spéculos', type: 'comptoir', gout: 'Chocolat blanc spéculos', tailles: TAILLES_BUCHE },
  { cle: 'buche-pistache', libelle: 'Bûche pistache', type: 'comptoir', gout: 'Pistache', tailles: TAILLES_BUCHE },
  { cle: 'buche-citron', libelle: 'Bûche citron', type: 'comptoir', gout: 'Citron', tailles: TAILLES_BUCHE },
  { cle: 'buche-matadi-chocolat', libelle: 'Bûche Matadi chocolat', type: 'comptoir', gout: 'Matadi', tailles: TAILLES_BUCHE },
  { cle: 'buche-3-chocolats', libelle: 'Bûche 3 chocolats', type: 'comptoir', gout: '3 chocolats', tailles: TAILLES_BUCHE },
];
