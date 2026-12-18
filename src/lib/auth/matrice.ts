// src/lib/auth/matrice.ts
//
// Qui a le droit d'appeler quoi. Une seule table, déclarée ici ; chaque route
// API appelle `exigerRole` avec le rôle de cette table, et le test
// `matrice.test.ts` vérifie mécaniquement que le code des routes y correspond.
// Propriétaire : agent `securite`.

import type { Role } from './roles.ts';

export type Methode = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type EntreeMatrice = {
  /** Rôle minimal exigé, ou `cle` pour une route authentifiée autrement (imprimante). */
  role: Role | 'cle';
  /** Ce que fait l'appel, pour le message « Seul le gérant peut … ». */
  action: string;
};

export const MATRICE_ACCES: Record<string, Partial<Record<Methode, EntreeMatrice>>> = {
  'src/app/api/commandes/route.ts': {
    GET: { role: 'tablette', action: 'consulter les commandes' },
    POST: { role: 'tablette', action: 'prendre une commande' },
    PATCH: { role: 'tablette', action: 'modifier une commande' },
    // Archivage J+2 / anonymisation : déclenché à l'ouverture de l'écran des
    // commandes, idempotent. Une tablette installée suffit.
    PUT: { role: 'tablette', action: 'ranger les commandes passées' },
  },
  // Galerie des photos modèles (26/10/2026) : la vendeuse les voit, le gérant les gère.
  'src/app/api/modeles/[fichier]/route.ts': {
    GET: { role: 'tablette', action: 'voir les photos des modèles' },
  },
  'src/app/api/photos-modeles/route.ts': {
    GET: { role: 'tablette', action: 'voir les photos des modèles' },
  },
  'src/app/api/photos-modeles/gestion/route.ts': {
    GET: { role: 'gerant', action: 'gérer les photos des modèles' },
    POST: { role: 'gerant', action: 'ajouter une photo de modèle' },
    PATCH: { role: 'gerant', action: 'ranger les photos des modèles' },
  },
  'src/app/api/calendrier/route.ts': {
    GET: { role: 'tablette', action: 'consulter le calendrier' },
  },
  'src/app/api/reglages/route.ts': { GET: { role: 'tablette', action: 'consulter les réglages' }, PUT: { role: 'gerant', action: 'modifier les réglages' } },
  // Rayons proposés sur l'écran des prévisions (22/11/2026).
  'src/app/api/reglages/previsions/route.ts': {
    GET: { role: 'tablette', action: 'consulter les rayons des prévisions' },
    PUT: { role: 'gerant', action: 'régler les rayons des prévisions' },
  },
  'src/app/api/inventaires/route.ts': {
    GET: { role: 'tablette', action: 'consulter un inventaire' },
    POST: { role: 'tablette', action: 'saisir un inventaire' },
  },
  'src/app/api/inventaires/commandes/route.ts': {
    GET: { role: 'tablette', action: 'consulter un inventaire' },
  },
  // Stock de la feuille de commande (22/11/2026) : farines, emballages, entretien…
  'src/app/api/stock/route.ts': {
    GET: { role: 'tablette', action: 'consulter le stock' },
    PUT: { role: 'tablette', action: 'compter le stock' },
  },
  // Photos de référence des articles du stock (22/11/2026). Le profil « manager » est le
  // filtre d'écran (comme pour tout l'appareil) : côté serveur, une tablette installée suffit.
  'src/app/api/stock/photos/route.ts': {
    POST: { role: 'tablette', action: 'ajouter une photo de stock' },
  },
  'src/app/api/stock/photos/[id]/route.ts': {
    GET: { role: 'tablette', action: 'voir une photo de stock' },
    DELETE: { role: 'tablette', action: 'retirer une photo de stock' },
  },
  'src/app/api/releves/route.ts': {
    GET: { role: 'tablette', action: 'consulter les relevés' },
  },
  'src/app/api/produits/route.ts': {
    GET: { role: 'tablette', action: 'consulter le catalogue' },
    POST: { role: 'gerant', action: 'ajouter un produit' },
    PUT: { role: 'gerant', action: 'modifier un produit' },
    DELETE: { role: 'gerant', action: 'retirer un produit' },
  },
  // Produit ajouté par un vendeur pendant le comptage, puis rangé par le manager
  // (propriétaire, 29/11/2026). Le profil « manager » est le filtre d'écran ; le
  // PATCH ne touche que les produits encore « à ranger ».
  'src/app/api/produits/hors-liste/route.ts': {
    POST: { role: 'tablette', action: 'ajouter un produit au comptage' },
    PATCH: { role: 'tablette', action: 'ranger un produit ajouté au comptage' },
  },
  'src/app/api/produits/reorganiser/route.ts': {
    PUT: { role: 'gerant', action: 'réordonner le catalogue' },
  },
  'src/app/api/tarifs/route.ts': {
    GET: { role: 'tablette', action: 'consulter les tarifs' },
    // HYPOTHÈSE À VALIDER : la création d'un tarif au comptoir (prix libre) est
    // réservée au gérant tant qu'il n'a pas dit qu'un vendeur peut le faire seul.
    // Effet à l'écran (FormulaireCommande, « retenir ce produit ») : hors accès
    // gérant, la ligne est bien ajoutée à la commande, mais le prix n'est pas
    // mémorisé dans la grille.
    POST: { role: 'gerant', action: 'créer un tarif' },
    PATCH: { role: 'gerant', action: 'modifier un tarif' },
  },
  // Produits ajoutés par le gérant depuis les réglages (30/11/2026) : lecture et écriture gérant.
  'src/app/api/catalogue/produits/route.ts': {
    GET: { role: 'gerant', action: 'gérer les produits ajoutés' },
    POST: { role: 'gerant', action: 'ajouter un produit' },
    PATCH: { role: 'gerant', action: 'modifier un produit ajouté' },
  },
  // Prix de tous les produits du tarif (R81) : lecture et changement réservés au gérant.
  'src/app/api/catalogue/prix/route.ts': {
    GET: { role: 'gerant', action: 'consulter les prix du tarif' },
    PATCH: { role: 'gerant', action: 'changer le prix d\'un produit' },
  },
  // Tailles des gâteaux (R87) : lecture et changement réservés au gérant.
  'src/app/api/catalogue/tailles/route.ts': {
    GET: { role: 'gerant', action: 'consulter les tailles des gâteaux' },
    POST: { role: 'gerant', action: 'ouvrir ou fermer une taille de gâteau' },
  },
  'src/app/api/gateaux/route.ts': {
    GET: { role: 'tablette', action: 'consulter les gâteaux' },
    POST: { role: 'gerant', action: 'ajouter une option de gâteau' },
    PATCH: { role: 'gerant', action: 'modifier les gâteaux' },
  },
  // Élévation : POST vérifie le CODE GÉRANT (limite de tentatives) et pose le
  // cookie gérant ; il ne peut donc pas lui-même exiger le rôle gérant.
  // DELETE referme l'accès gérant de la tablette.
  'src/app/api/gestion/route.ts': {
    GET: { role: 'tablette', action: "voir l'accès manager" },
    POST: { role: 'tablette', action: 'ouvrir le profil manager' },
    DELETE: { role: 'tablette', action: 'fermer le profil manager' },
  },
  // Notifications du manager (21/11/2026) : tout appareil lit la clé, seul le gérant abonne l'appareil.
  'src/app/api/notifications/abonnement/route.ts': {
    GET: { role: 'tablette', action: 'activer les notifications' },
    POST: { role: 'gerant', action: 'recevoir les notifications du manager' },
    DELETE: { role: 'gerant', action: 'arrêter les notifications du manager' },
  },
  'src/app/api/notifications/evenement/route.ts': {
    POST: { role: 'tablette', action: 'prévenir le manager' },
  },
  // R79 (03/12/2026) — « Fournil à modifier » : le manager et le fournil lisent les alertes ;
  // « C'est corrigé » sans code gérant, comme les autres écrans du manager.
  'src/app/api/alertes-fournil/route.ts': {
    GET: { role: 'tablette', action: 'consulter les alertes du fournil' },
    PATCH: { role: 'tablette', action: 'marquer le fournil comme corrigé' },
  },
  // R80 (04/12/2026) — « Fermez le garage » : le manager demande, les vendeurs répondent
  // « J'ai appuyé ». Le profil « manager » est le filtre d'écran, comme pour ses autres écrans.
  'src/app/api/garage/route.ts': {
    GET: { role: 'tablette', action: 'consulter l’alerte du garage' },
    POST: { role: 'tablette', action: 'demander de fermer le garage' },
    PATCH: { role: 'tablette', action: 'répondre à l’alerte du garage' },
  },
  // Brouillons de commande WhatsApp (21/11/2026) : écran du profil Manager ; pas de code gérant à chaque
  // action (décision du propriétaire) — la protection est celle des autres écrans du manager.
  'src/app/api/brouillons/route.ts': {
    GET: { role: 'tablette', action: 'consulter les brouillons' },
    POST: { role: 'tablette', action: 'créer un brouillon de commande' },
    PATCH: { role: 'tablette', action: 'modifier un brouillon de commande' },
  },
  // Assistant du manager (12/12/2026) : le jeton manager est exigé dans la route
  // (`appareilManagerActif`) : une élévation gérant de 30 min ne suffit pas.
  'src/app/api/assistant/route.ts': {
    GET: { role: 'tablette', action: 'voir si l’assistant est disponible' },
    POST: { role: 'tablette', action: 'demander à l’assistant' },
    PATCH: { role: 'tablette', action: 'noter la suite d’une demande' },
  },
  // Photos des clients (29/11/2026). La tablette ouvre le dépôt et lit les photos ;
  // le client, lui, n'a pas de session : il passe par la route à jeton ci-dessous.
  'src/app/api/photos-client/route.ts': {
    POST: { role: 'tablette', action: 'recevoir la photo d’un client' },
    GET: { role: 'tablette', action: 'voir les photos des clients' },
    DELETE: { role: 'tablette', action: 'retirer la photo d’un client' },
  },
  'src/app/api/photos-client/[id]/route.ts': {
    GET: { role: 'tablette', action: 'voir la photo d’un client' },
  },
  // Dépôt public : authentifié par le jeton de l'adresse (comme l'imprimante par sa clé).
  'src/app/api/photo-client/[cle]/route.ts': {
    GET: { role: 'cle', action: 'ouvrir le dépôt de photo' },
    POST: { role: 'cle', action: 'déposer une photo' },
    DELETE: { role: 'cle', action: 'retirer une photo déposée' },
  },
  'src/app/api/impression/route.ts': {
    GET: { role: 'tablette', action: "suivre l'impression" },
    POST: { role: 'tablette', action: 'imprimer une commande' },
  },
  'src/app/api/cloudprnt/[cle]/route.ts': {
    GET: { role: 'cle', action: 'imprimante' },
    POST: { role: 'cle', action: 'imprimante' },
    DELETE: { role: 'cle', action: 'imprimante' },
  },
};
