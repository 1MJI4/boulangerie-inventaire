// src/assistant/essais/contexte.ts
//
// Jeu d'essai : le contexte réel de l'assistant (catalogue des fichiers de
// données, réglages par défaut du domaine), à la date supposée de chaque essai.
// Même construction que `harnais.test.ts`. Propriétaire : agent `tests`.

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { creerApiCatalogue } from '../../catalogue/catalogue.ts';
import { chargerCatalogueDepuisDossier } from '../../catalogue/chargerFichiers.ts';
import { CORRESPONDANCES_COMPTOIR } from '../../catalogue/correspondancesComptoir.ts';
import { GOUTS_SUR_COMMANDE } from '../../catalogue/goutsSurCommande.ts';
import { LIBELLES_SELON_GOUT } from '../../catalogue/libellesSelonGout.ts';
import { RACCOURCIS_GATEAUX } from '../../catalogue/raccourcisGateaux.ts';
import type { ContexteProposition } from '../../domaine/assistant.ts';
import type { ContexteReglage, GateauReglableVue } from '../../domaine/assistantReglages.ts';
import { etatsDOrigine, gateauxReglables } from '../../domaine/taillesReglables.ts';
import type { FicheTarifee } from '../../domaine/types.ts';
import type { JourFerme } from '../../domaine/calendrier.ts';
import { resoudreDepuisCatalogue } from '../../domaine/commande.ts';
import {
  DELAIS_PAR_DEFAUT,
  FERMETURE_PAR_DEFAUT,
  OUVERTURE_PAR_DEFAUT,
  REGLEMENT_COMMANDE,
  TAILLES_INTERDITES,
} from '../../domaine/constantes.ts';
import { nomJour, nomJourIso } from '../../domaine/reglement.ts';
import { clesHorsCommande, lectureDepuisRayons } from '../catalogue.ts';
import type { ContexteDuJour } from '../consignes.ts';
import type { DependancesHarnais } from '../harnais.ts';
import type { Essai } from './types.ts';

/** Jour de fermeture hebdomadaire du magasin : le deuxième jour ISO (donnée, jamais écrit en lettres). */
const JOUR_FERMETURE_ISO = 2;
const FERMES: JourFerme[] = [
  { id: 1, nature: 'hebdomadaire', jourSemaineIso: JOUR_FERMETURE_ISO, libelle: nomJourIso(JOUR_FERMETURE_ISO) },
];

const charge = chargerCatalogueDepuisDossier();
if (!charge.ok) throw new Error('Jeu d’essai : le catalogue des fichiers de données ne se charge pas.');
const api = creerApiCatalogue(charge.catalogue);

function ficheDuTarif(cle: string, date: string): FicheTarifee | null {
  const produit = api.getProduit(cle);
  const prix = api.getPrix(cle, date);
  return produit.ok && prix.ok ? { produit: produit.donnees, prix: prix.donnees } : null;
}

/** Gâteaux dont le manager règle les tailles, dans leur état d'origine, avec les libellés du tarif à la lettre. */
export function gateauxReglablesEssai(date: string): GateauReglableVue[] {
  const libelle = (cle: string): string | null => {
    const f = ficheDuTarif(cle, date);
    if (f === null) return null;
    return f.produit.sousCategorie ? `${f.produit.produit} ${f.produit.sousCategorie}` : f.produit.produit;
  };
  const vues: GateauReglableVue[] = [];
  for (const g of gateauxReglables(CORRESPONDANCES_COMPTOIR, TAILLES_INTERDITES, etatsDOrigine(TAILLES_INTERDITES))) {
    const nom = g.gout ?? libelle(g.surCommande);
    if (nom === null) continue;
    const tailles = g.tailles.flatMap((t) => {
      const l = t.partsMin !== null ? `${nom} ${t.parts}P` : libelle(t.cle);
      return l === null ? [] : [{ ...t, libelle: l, prixCentimes: null }];
    });
    if (tailles.length > 0) vues.push({ ...g, libelle: nom, tailles });
  }
  return vues;
}

/** Contexte des réglages pour le harnais : aucun produit ajouté, tarif des fichiers de données. */
export function reglagesEssai(date: string): ContexteReglage {
  return {
    rayons: ['Boulangerie', 'Viennoiserie'],
    taillesStandard: [4, 6, 8, 10, 15, 20, 25, 30],
    rayonGateauxComptoir: 'Gâteaux et tartes',
    rayonGateauxSurCommande: 'Gâteaux sur commande',
    doublon: () => null,
    nomUtilisable: (n) => /[a-z0-9]/i.test(n),
    gateaux: gateauxReglablesEssai(date),
    ficheDe: (id) => ficheDuTarif(id, date),
    ajoutes: new Set<string>(),
  };
}

/** Tout ce dont le harnais a besoin, sauf le fournisseur (faux ou vrai selon l'appelant). */
export function dependancesEssai(essai: Essai): Omit<DependancesHarnais, 'fournisseur'> {
  const date = essai.aujourdhui;
  const contexte: ContexteProposition = {
    resoudre: resoudreDepuisCatalogue(api),
    joursFermes: FERMES,
    delais: DELAIS_PAR_DEFAUT,
    reglement: REGLEMENT_COMMANDE,
    correspondancesComptoir: CORRESPONDANCES_COMPTOIR,
    goutsSurCommande: GOUTS_SUR_COMMANDE,
    taillesInterdites: TAILLES_INTERDITES,
    libellesSelonGout: LIBELLES_SELON_GOUT,
    aujourdhui: date,
    heure: essai.heure,
  };
  const duJour: ContexteDuJour = {
    date,
    jourEnLettres: nomJour(date),
    heure: essai.heure,
    joursFermes: FERMES.map((f) => f.libelle),
    ouverture: `${OUVERTURE_PAR_DEFAUT} – ${FERMETURE_PAR_DEFAUT}`,
    tailles: REGLEMENT_COMMANDE.taillesGateau,
  };
  return { lecture: lectureDepuisRayons(date, api.listerParCategorie(date), GOUTS_SUR_COMMANDE, RACCOURCIS_GATEAUX, [], clesHorsCommande(CORRESPONDANCES_COMPTOIR), new Set(), gateauxReglablesEssai(date)), contexte, reglages: reglagesEssai(date), duJour };
}

/** Les essais du dossier `discussions/`, triés par nom de fichier. */
export function chargerEssais(): Essai[] {
  const dossier = fileURLToPath(new URL('./discussions/', import.meta.url));
  return readdirSync(dossier)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(`${dossier}${f}`, 'utf8')) as Essai);
}
