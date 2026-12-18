// src/assistant/essais/lancer.ts
//
// Jeu d'essai de l'assistant du manager : lancement MANUEL et PAYANT, avec la
// vraie IA. Jamais lancé par `npm test`.
//
//   node --env-file=.env.recette src/assistant/essais/lancer.ts [filtre]
//
// `filtre` : un morceau du nom d'un essai (« layer », « 03 »…). Sans filtre,
// tous les essais. N'affiche jamais la clé. Code de sortie 1 s'il y a un écart,
// une panne, ou si la clé manque. Propriétaire : agent `tests`.

import { creerFournisseur, lireConfigurationAssistant } from '../fournisseurs/index.ts';
import { traiterDemande } from '../harnais.ts';
import { comparer, type Ecart } from './comparer.ts';
import { chargerEssais, dependancesEssai } from './contexte.ts';

async function lancer(filtre: string): Promise<number> {
  const config = lireConfigurationAssistant(process.env);
  if (config === null) {
    console.error('Pas de clé pour l’assistant : lancez avec --env-file=.env.recette (clé ANTHROPIC_API_KEY).');
    return 1;
  }
  const fournisseur = creerFournisseur(config);
  const essais = chargerEssais().filter((e) => e.nom.toLocaleLowerCase('fr').includes(filtre.toLocaleLowerCase('fr')));
  if (essais.length === 0) {
    console.error(`Aucun essai ne correspond à « ${filtre} ».`);
    return 1;
  }
  console.log(`Fournisseur ${config.fournisseur}, modèle ${config.modele} : ${essais.length} essai(s).\n`);

  let entree = 0;
  let sortie = 0;
  const tousLesEcarts: Ecart[] = [];
  for (const essai of essais) {
    const reponse = await traiterDemande(
      { texte: essai.texte, images: [], consigne: essai.consigne ?? null, precedente: null, precedenteReglage: null },
      { ...dependancesEssai(essai), fournisseur },
    );
    entree += reponse.unites.entree;
    sortie += reponse.unites.sortie;
    const ecarts = comparer(essai, reponse);
    tousLesEcarts.push(...ecarts);
    const statut = ecarts.length === 0 ? 'RÉUSSI' : `${ecarts.length} ÉCART(S)`;
    console.log(`${statut}  ${essai.nom}  (${reponse.tours} tour(s), ${reponse.unites.entree} unités en entrée, ${reponse.unites.sortie} en sortie)`);
    for (const e of ecarts) console.log(`    ${e.champ} : attendu ${e.attendu}, reçu ${e.recu}`);
  }
  console.log(`\nTotal : ${entree} unités en entrée, ${sortie} en sortie.`);
  console.log(tousLesEcarts.length === 0 ? 'Tout est conforme.' : `${tousLesEcarts.length} écart(s) : ne pas brancher ce modèle.`);
  return tousLesEcarts.length === 0 ? 0 : 1;
}

process.exitCode = await lancer(process.argv[2] ?? '');
