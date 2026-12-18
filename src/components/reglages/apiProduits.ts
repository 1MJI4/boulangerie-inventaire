// src/components/reglages/apiProduits.ts
//
// Appels de l'écran « Produits » à /api/catalogue/produits. Le refus du serveur
// (ou de la connexion) revient en `Echec` typé, jamais en texte technique.

import { echecReseau, lireReponse } from '@/components/commande/modele';
import type { Resultat } from '@/domaine/resultat';
import type { LignePrixTarif, PrixChange, ProduitAjouteVue } from '@/catalogue/produitsAjoutesBase';
import type { GateauReglableVue } from '@/catalogue/taillesBase';
import type { EtatTaille } from '@/domaine/taillesReglables';

export type { EtatTaille, GateauReglableVue, LignePrixTarif, PrixChange, ProduitAjouteVue };

/** GET : produits ajoutés, rayons où un produit simple peut entrer, tailles standard. */
export type ListeProduits = { produits: ProduitAjouteVue[]; rayons: string[]; taillesStandard: number[] };

const URL_PRODUITS = '/api/catalogue/produits';

export async function lireProduits(): Promise<Resultat<ListeProduits>> {
  try {
    return await lireReponse<ListeProduits>(await fetch(URL_PRODUITS, { cache: 'no-store' }));
  } catch {
    return echecReseau();
  }
}

export async function ecrireProduit(methode: 'POST' | 'PATCH', corps: Record<string, unknown>): Promise<Resultat<ProduitAjouteVue>> {
  try {
    return await lireReponse<ProduitAjouteVue>(
      await fetch(URL_PRODUITS, { method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }),
    );
  } catch {
    return echecReseau();
  }
}

const URL_PRIX = '/api/catalogue/prix';

/** GET « Prix du tarif » (R81) : tous les produits du catalogue de commande, chacun une fois. */
export async function lirePrixTarif(): Promise<Resultat<{ produits: LignePrixTarif[] }>> {
  try {
    return await lireReponse<{ produits: LignePrixTarif[] }>(await fetch(URL_PRIX, { cache: 'no-store' }));
  } catch {
    return echecReseau();
  }
}

/** PATCH « Prix du tarif » : prix tel que tapé (le serveur le lit), prénom du manager. */
export async function changerPrixTarif(corps: { cleCatalogue: string; prix: string; par: string }): Promise<Resultat<PrixChange>> {
  try {
    return await lireReponse<PrixChange>(
      await fetch(URL_PRIX, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }),
    );
  } catch {
    return echecReseau();
  }
}

const URL_TAILLES = '/api/catalogue/tailles';

/** GET « Tailles des gâteaux » (R87) : gâteaux réglables, chaque taille ouverte ou fermée, avec son prix du tarif. */
export async function lireTailles(): Promise<Resultat<{ gateaux: GateauReglableVue[] }>> {
  try {
    return await lireReponse<{ gateaux: GateauReglableVue[] }>(await fetch(URL_TAILLES, { cache: 'no-store' }));
  } catch {
    return echecReseau();
  }
}

/** POST : ouvre (`fermer: false`) ou ferme une taille ; prénom du manager. Effet immédiat au serveur. */
export async function changerTailleGateau(corps: { cle: string; fermer: boolean; par: string }): Promise<Resultat<EtatTaille>> {
  try {
    return await lireReponse<EtatTaille>(
      await fetch(URL_TAILLES, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }),
    );
  } catch {
    return echecReseau();
  }
}

/** Accès manager perdu : l'écran redemande le code au lieu de rester muet. */
export function accesPerdu(code: string): boolean {
  return code === 'ERR_DROIT_INSUFFISANT' || code === 'ERR_SESSION_EXPIREE';
}
