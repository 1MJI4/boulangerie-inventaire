// src/lib/profils.ts
//
// Chaque tablette est dédiée à un poste : celle du comptoir au vendeur, celle
// du fournil au pâtissier. Plutôt que des comptes et des mots de passe — que
// personne ne tapera à 4h du matin et que tout le monde finirait par partager —
// l'appareil retient son profil, et n'affiche que les écrans de ce rôle.
//
// Ce n'est pas une barrière de sécurité : c'est un filtre qui évite qu'un
// vendeur atterrisse par erreur sur le catalogue. Les opérations destructrices
// restent protégées par le code de gestion, côté serveur.

import type { Poste } from './postes';

export const PROFILS = ['vendeur', 'patissier', 'boulanger', 'manager'] as const;
export type Profil = (typeof PROFILS)[number];

type DefinitionProfil = {
  libelle: string;
  description: string;
  /** Écran ouvert par défaut quand on arrive sur l'application. */
  accueil: string;
  /** Écrans visibles dans la barre de navigation, dans cet ordre. */
  ecrans: string[];
  /** Pour le fournil : le poste est imposé, l'onglet disparaît. */
  posteImpose?: Poste;
  /** Le passage à ce profil demande le code de gestion. */
  protege?: boolean;
};

export const DEFINITIONS: Record<Profil, DefinitionProfil> = {
  vendeur: {
    libelle: 'Vendeur',
    description: 'Prendre les commandes, compter le rayon',
    // Accueil propre au vendeur (22/10/2026) : nouvelle commande, comptage, retraits du jour.
    accueil: '/',
    ecrans: ['/saisie-vendeur', '/commandes'],
  },
  patissier: {
    libelle: 'Pâtissier',
    description: 'Viennoiserie, pâtisserie, makla et beignets',
    accueil: '/planification-demain',
    ecrans: ['/planification-demain', '/saisie-production'],
    posteImpose: 'patissier',
  },
  boulanger: {
    libelle: 'Boulanger',
    description: 'Pains, pains spéciaux et briochés',
    accueil: '/planification-demain',
    ecrans: ['/planification-demain', '/saisie-production'],
    posteImpose: 'boulanger',
  },
  manager: {
    libelle: 'Manager',
    description: 'Tous les écrans, prévisions et statistiques',
    // Le manager ouvre l'application sur les commandes (propriétaire, 20/11/2026).
    accueil: '/commandes',
    // Ordre = ordre de la barre d'onglets (les quatre premiers sont visibles, le
    // reste est sous « Plus »). Le comptage du restant se fait tous les soirs :
    // il passe en deuxième. La production réalisée et ses réglages se font
    // rarement : ils sont au fond (propriétaire, 20/11/2026).
    ecrans: [
      '/commandes',
      // Stock de la feuille de commande (22/11/2026) : en deuxième onglet. Le comptage
      // des invendus (« Comptage ») passe sous « Plus ».
      '/stock',
      '/saisie-prevue',
      '/planification-demain',
      '/saisie-vendeur',
      // Brouillons de commande WhatsApp (21/11/2026) : réservés au manager, sous « Plus ».
      '/brouillons',
      // Assistant du manager (12/12/2026) : sous « Plus », retiré de la barre quand il
      // n'est pas configuré sur le serveur (`ecransVisibles`).
      '/assistant',
      '/inventaire',
      '/dashboard',
      '/saisie-production',
      // « Historique » (prévisions) : remplacé par le tableau de bord (propriétaire, 29/11/2026).
      // L'adresse /historique-previsions redirige vers /dashboard.
      '/commandes/reglages',
      // Comptage de la Glory (page de test du 17/11/2026) : RETIRÉ pour l'instant
      // (propriétaire, 19/11/2026). L'écran et ses règles restent dans le code
      // (`src/app/glory`, `src/domaine/caisse.ts`) ; pour le remettre, rajouter '/glory' ici.
    ],
    protege: true,
  },
};

export const LIBELLES_ECRANS: Record<string, string> = {
  '/': 'Accueil',
  '/commandes': 'Commandes',
  '/commandes/reglages': 'Réglages commandes',
  '/commandes/nouvelle': 'Nouvelle commande',
  '/brouillons': 'Brouillons',
  '/assistant': 'Assistant',
  '/saisie-prevue': 'Prévisions',
  '/planification-demain': 'Fournil',
  '/saisie-production': 'Production',
  '/saisie-vendeur': 'Comptage',
  '/stock': 'Stock',
  '/inventaire': 'Inventaire',
  '/dashboard': 'Tableau de bord',
  '/glory': 'Glory',
};

export function estProfil(valeur: string | null | undefined): valeur is Profil {
  return !!valeur && (PROFILS as readonly string[]).includes(valeur);
}

/** Écran de l'assistant du manager (12/12/2026). */
export const ECRAN_ASSISTANT = '/assistant';

/**
 * Les écrans du profil, sans l'assistant quand il n'est pas disponible (clé absente
 * sur le serveur) : l'entrée n'apparaît pas. `ecranAutorise` ne change pas : la page
 * ouverte quand même dit que l'assistant manque, avec la sortie vers le formulaire.
 */
export function ecransVisibles(profil: Profil, assistantDisponible: boolean): string[] {
  const ecrans = DEFINITIONS[profil].ecrans;
  return assistantDisponible ? [...ecrans] : ecrans.filter((e) => e !== ECRAN_ASSISTANT);
}

/** L'accueil reste ouvert à tous : c'est de là qu'on change de profil. */
export function ecranAutorise(profil: Profil, chemin: string): boolean {
  if (chemin === '/') return true;
  return DEFINITIONS[profil].ecrans.some(
    (ecran) => chemin === ecran || chemin.startsWith(`${ecran}/`)
  );
}
