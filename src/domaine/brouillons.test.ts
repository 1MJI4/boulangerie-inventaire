// node --test src/domaine/brouillons.test.ts
//
// Brouillons de commande WhatsApp (propriétaire, 21/11/2026). Aucun vrai IBAN ici :
// valeurs de test, sans rapport avec la production.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alerteExpirationDue,
  apresModification,
  brouillonModifiable,
  clientDuBrouillon,
  telephoneDuBrouillon,
  type ModificationBrouillon,
  delaiPaiementMinutes,
  echeancePaiement,
  etatBrouillon,
  formaterCompteARebours,
  jourDuMessage,
  lienWhatsApp,
  messagePaiement,
  montantDuMessage,
  referencePaiement,
  secondesRestantes,
  type EntreeMessage,
} from './brouillons.ts';

const T0 = new Date('2026-11-21T18:00:00Z');

test('délai : 5 minutes le jour même, 1 heure les jours suivants', () => {
  assert.equal(delaiPaiementMinutes('2026-11-21', '2026-11-21'), 5);
  assert.equal(delaiPaiementMinutes('2026-11-22', '2026-11-21'), 60);
  assert.equal(delaiPaiementMinutes('2026-11-21T00:00:00.000Z', '2026-11-21'), 5);
});

test('état : en attente, puis expiré à l’échéance, jamais effacé', () => {
  const echeance = echeancePaiement(T0, 5);
  assert.equal(etatBrouillon({ statut: 'en_attente', echeanceLe: echeance }, new Date(T0.getTime() + 4 * 60_000 + 59_000)), 'en_attente');
  assert.equal(etatBrouillon({ statut: 'en_attente', echeanceLe: echeance }, new Date(T0.getTime() + 5 * 60_000)), 'expire');
  assert.equal(etatBrouillon({ statut: 'confirme', echeanceLe: echeance }, new Date(T0.getTime() + 999_000_000)), 'confirme');
  assert.equal(etatBrouillon({ statut: 'abandonne', echeanceLe: echeance }, T0), 'abandonne');
});

test('compte à rebours', () => {
  assert.equal(secondesRestantes(echeancePaiement(T0, 5), new Date(T0.getTime() + 60_000)), 240);
  assert.equal(secondesRestantes(echeancePaiement(T0, 5), new Date(T0.getTime() + 600_000)), 0);
  assert.equal(formaterCompteARebours(240), '04:00');
  assert.equal(formaterCompteARebours(3599), '59:59');
  assert.equal(formaterCompteARebours(3600), '1:00:00');
});

test('alerte « non payé » : 5 minutes après l’expiration, une seule fois', () => {
  const b = { statut: 'en_attente' as const, echeanceLe: echeancePaiement(T0, 5), expireNotifieLe: null };
  assert.equal(alerteExpirationDue(b, new Date(T0.getTime() + 9 * 60_000 + 59_000)), false);
  assert.equal(alerteExpirationDue(b, new Date(T0.getTime() + 10 * 60_000)), true);
  assert.equal(alerteExpirationDue({ ...b, expireNotifieLe: new Date() }, new Date(T0.getTime() + 20 * 60_000)), false);
  assert.equal(alerteExpirationDue({ ...b, statut: 'confirme' as never }, new Date(T0.getTime() + 20 * 60_000)), false);
});

test('référence : jour de création + numéro', () => {
  assert.equal(referencePaiement('2026-11-21', 727), '21/11-727');
});

const base: EntreeMessage = {
  langue: 'fr',
  lignes: [{ quantite: 15, libelle: 'Piccolo — blanc' }],
  retraitLe: '2026-11-21',
  retraitHeure: '14:00',
  totalCentimes: 900,
  reference: '21/11-727',
  delaiMinutes: 5,
  beneficiaire: 'BÉNÉFICIAIRE TEST',
  iban: 'BE00 0000 0000 0000',
};

test('message français : lignes, jour, heure, total, compte, communication, délai', () => {
  const m = messagePaiement(base);
  assert.match(m, /^Je vous envoie ce message pour confirmer votre commande de :/);
  assert.match(m, /\* 15 Piccolo — blanc/);
  assert.match(m, /Pour samedi 21\/11 à 14h00\./);
  assert.match(m, /règlement de 9,00\s€/);
  assert.match(m, /Bénéficiaire : BÉNÉFICIAIRE TEST/);
  assert.match(m, /IBAN : BE00 0000 0000 0000/);
  assert.match(m, /Communication :\nCommande 21\/11-727/);
  assert.match(m, /dans les 5 minutes\./);
});

test('message anglais : jour, heure 12 h, montant « €46.00 », délai d’une heure', () => {
  const m = messagePaiement({
    ...base,
    langue: 'en',
    lignes: [{ quantite: 6, libelle: 'Crème fraîche', basePrix: 'personne' }],
    retraitHeure: '16:00',
    totalCentimes: 4600,
    delaiMinutes: 60,
  });
  assert.match(m, /^I’m sending you this message to confirm the following order:/);
  assert.match(m, /\* Crème fraîche for 6 people/);
  assert.match(m, /For Saturday, 21 November, at 4:00 PM\./);
  assert.match(m, /payment of €46\.00 to the following bank account/);
  assert.match(m, /Payment reference: Order 21\/11-727/);
  assert.match(m, /within one hour\./);
});

test('sans heure : pas de « à … » ; au kilo : poids lisible', () => {
  const m = messagePaiement({ ...base, retraitHeure: null, lignes: [{ quantite: 1500, libelle: 'Sellou', unite: 'kg' }] });
  assert.match(m, /Pour samedi 21\/11\./);
  assert.match(m, /\* 1,500 kg Sellou/);
});

test('mise en forme du jour et du montant', () => {
  assert.equal(jourDuMessage('2026-11-22', 'fr'), 'dimanche 22/11');
  assert.equal(jourDuMessage('2026-11-22', 'en'), 'Sunday, 22 November');
  assert.equal(montantDuMessage(4600, 'en'), '€46.00');
  assert.match(montantDuMessage(910, 'fr'), /^9,10\s€$/);
});

test('lien WhatsApp : numéro belge normalisé, texte encodé, numéro inutilisable refusé', () => {
  assert.equal(lienWhatsApp('0472 25 05 78', 'Bonjour ça va'), 'https://wa.me/32472250578?text=Bonjour%20%C3%A7a%20va');
  assert.equal(lienWhatsApp('+32 472 25 05 78', 'x'), 'https://wa.me/32472250578?text=x');
  assert.equal(lienWhatsApp('0032472250578', 'x'), 'https://wa.me/32472250578?text=x');
  assert.equal(lienWhatsApp('12', 'x'), null);
  assert.equal(lienWhatsApp('', 'x'), null);
});

test('goût dit au client : « Bavarois (Vanille) » ; jamais répété quand le nom le dit déjà (03/12/2026)', () => {
  const m = messagePaiement({
    ...base,
    lignes: [
      { quantite: 10, libelle: 'Bavarois', basePrix: 'personne', gouts: ['Vanille'] },
      { quantite: 15, libelle: 'Matadi chocolat', basePrix: 'personne', gouts: [] },
      { quantite: 1, libelle: 'Matadi chocolat 6P', gouts: ['Matadi chocolat'] },
      { quantite: 40, libelle: 'Pièce montée 2 étages', basePrix: 'personne', gouts: ['Vanille', 'Chocolat'] },
    ],
  });
  assert.match(m, /\* Bavarois \(Vanille\) pour 10 personnes/);
  assert.match(m, /\* Matadi chocolat pour 15 personnes/);
  assert.match(m, /\* 1 Matadi chocolat 6P\n/);
  assert.match(m, /\* Pièce montée 2 étages \(Vanille, Chocolat\) pour 40 personnes/);
});

test('écriture sur le gâteau : reprise telle quelle dans le message, en français et en anglais (04/12/2026)', () => {
  const lignes = [
    { quantite: 10, libelle: 'Bavarois', basePrix: 'personne', gouts: ['Vanille'], ecriture: '  Joyeux anniversaire  Lina ' },
    { quantite: 1, libelle: 'Matadi chocolat 6P', ecriture: null },
    { quantite: 15, libelle: 'Piccolo — blanc', ecriture: '   ' },
  ];
  const fr = messagePaiement({ ...base, lignes });
  assert.match(fr, /\* Bavarois \(Vanille\) pour 10 personnes — écriture : « Joyeux anniversaire Lina »\n/);
  assert.match(fr, /\* 1 Matadi chocolat 6P\n/);
  assert.match(fr, /\* 15 Piccolo — blanc\n/);
  const en = messagePaiement({ ...base, langue: 'en', lignes });
  assert.match(en, /\* Bavarois \(Vanille\) for 10 people — writing on the cake: “Joyeux anniversaire Lina”\n/);
});

/* ------------------------------------------------- Modifier un brouillon (13/12/2026) */

test('modifiable : en attente ou délai dépassé ; payé ou écarté, plus jamais', () => {
  assert.equal(brouillonModifiable('en_attente'), true);
  assert.equal(brouillonModifiable('expire'), true);
  assert.equal(brouillonModifiable('confirme'), false);
  assert.equal(brouillonModifiable('abandonne'), false);
});

test('nom et numéro gardés sur le brouillon : ceux de la saisie, « WhatsApp » sans nom', () => {
  assert.equal(clientDuBrouillon({ client: '  Mme   Dupont ' }), 'Mme Dupont');
  assert.equal(clientDuBrouillon({}), 'WhatsApp');
  assert.equal(telephoneDuBrouillon({ telephone: ' 0470 11 22 33 ' }), '0470 11 22 33');
  assert.equal(telephoneDuBrouillon({}), '');
});

// Montants de TEST (centimes), sans rapport avec le tarif : seule leur différence compte.
const ANCIEN_TOTAL = 4200;
const NOUVEAU_TOTAL = 6150;
const REFERENCE = '13/12-727';

/** L'ancienne version du brouillon : tout y est différent de la nouvelle, pour prouver que rien n'en reste. */
const AVANT = {
  client: 'Karim',
  telephone: '0470 00 00 01',
  retraitLe: '2026-12-16',
  retraitHeure: '10:00',
  totalCentimes: ANCIEN_TOTAL,
  resume: [{ quantite: 12, libelle: 'Mini pizza' }],
};

const NOUVELLE_SAISIE = {
  client: 'Mme Dupont',
  telephone: '0470 11 22 33',
  dateRetrait: '2026-12-19',
  heureRetrait: '14:30',
  origine: 'whatsapp',
  vendeur: 'Sara',
  remarques: 'sans noix',
  lignes: [{ produitId: 'gateaux-sur-commande/layer-cake', quantite: 25, gouts: ['Vanille'], texteGateau: 'Bon anniversaire' }],
};
const NOUVEAU_CALCUL = {
  totalCentimes: NOUVEAU_TOTAL,
  dateRetrait: '2026-12-19',
  heureRetrait: '14:30',
  lignes: [{ quantite: 25, libelle: 'Layer Cake', basePrix: 'personne', gouts: ['Vanille'], ecriture: 'Bon anniversaire' }],
};
const MAINTENANT = new Date('2026-12-13T15:00:00Z');

function modifier(deja?: ModificationBrouillon[]) {
  return apresModification({
    saisie: NOUVELLE_SAISIE,
    calcule: NOUVEAU_CALCUL,
    langue: 'en',
    par: 'Nadia',
    ancien: { totalCentimes: AVANT.totalCentimes, modifications: deja },
    maintenant: MAINTENANT,
    aujourdhui: '2026-12-13',
  });
}

test('modification : client, téléphone, retrait, total, langue et résumé sont ceux de la nouvelle saisie', () => {
  const m = modifier();
  assert.equal(m.client, 'Mme Dupont');
  assert.equal(m.telephone, '0470 11 22 33');
  assert.equal(m.retraitLe, '2026-12-19');
  assert.equal(m.retraitHeure, '14:30');
  assert.equal(m.totalCentimes, NOUVEAU_TOTAL);
  assert.equal(m.langue, 'en');
  assert.deepEqual(m.corps.resume, NOUVEAU_CALCUL.lignes);
  assert.equal(m.totalModifie, true);
});

test('modification : ce qui part à « Paiement reçu » est la nouvelle saisie entière, avec le nouveau total', () => {
  const m = modifier();
  // La route rejoue `corps.saisie` et pose l'acompte = `totalCentimes` du brouillon : les deux sont remplacés.
  assert.deepEqual(m.corps.saisie, NOUVELLE_SAISIE);
  assert.equal(m.totalCentimes, NOUVEAU_CALCUL.totalCentimes);
  // Aucune trace de l'ancienne version dans ce qui sera rejoué.
  const rejoue = JSON.stringify(m.corps.saisie) + JSON.stringify(m.corps.resume);
  for (const vieux of ['Karim', '0470 00 00 01', '2026-12-16', '10:00', 'Mini pizza']) assert.equal(rejoue.includes(vieux), false, vieux);
});

test('modification : le message FR et EN et le lien WhatsApp se refont sur le brouillon modifié', () => {
  const m = modifier();
  for (const langue of ['fr', 'en'] as const) {
    const texte = messagePaiement({
      langue,
      lignes: m.corps.resume,
      retraitLe: m.retraitLe,
      retraitHeure: m.retraitHeure,
      totalCentimes: m.totalCentimes,
      reference: REFERENCE,
      delaiMinutes: 60,
      beneficiaire: 'TEST BENEFICIAIRE',
      iban: 'BE00 0000 0000 0000',
    });
    // Nouveau : produit, quantité, goût, écriture, jour, heure, total, référence (inchangée).
    assert.ok(texte.includes(langue === 'fr' ? 'Layer Cake (Vanille) pour 25 personnes' : 'Layer Cake (Vanille) for 25 people'), texte);
    assert.ok(texte.includes('Bon anniversaire'));
    assert.ok(texte.includes(jourDuMessage('2026-12-19', langue)));
    assert.ok(texte.includes(langue === 'fr' ? '14h30' : '2:30 PM'));
    assert.ok(texte.includes(montantDuMessage(NOUVEAU_TOTAL, langue)));
    assert.ok(texte.includes(REFERENCE));
    // Ancien : plus rien.
    assert.equal(texte.includes('Mini pizza'), false);
    assert.equal(texte.includes(montantDuMessage(ANCIEN_TOTAL, langue)), false);
    assert.equal(texte.includes(jourDuMessage(AVANT.retraitLe, langue)), false);
    assert.equal(texte.includes(langue === 'fr' ? '10h00' : '10:00 AM'), false);
    // Le lien part vers le NOUVEAU numéro, avec le nouveau texte.
    const lien = lienWhatsApp(m.telephone, texte);
    assert.ok(lien !== null && lien.startsWith('https://wa.me/32470112233?text='));
    assert.equal(decodeURIComponent(lien.split('?text=')[1]), texte);
  }
});

test('modification : le délai repart (1 h, ou 5 min pour un retrait le jour même) et l’alerte « non payé » se réarme', () => {
  const m = modifier();
  assert.equal(m.relanceLe.getTime(), MAINTENANT.getTime());
  assert.equal(m.echeanceLe.getTime(), MAINTENANT.getTime() + 60 * 60_000);
  assert.equal(m.expireNotifieLe, null);
  const jourMeme = apresModification({
    saisie: NOUVELLE_SAISIE,
    calcule: { ...NOUVEAU_CALCUL, dateRetrait: '2026-12-13' },
    langue: 'fr',
    par: 'Nadia',
    ancien: { totalCentimes: ANCIEN_TOTAL },
    maintenant: MAINTENANT,
    aujourdhui: '2026-12-13',
  });
  assert.equal(jourMeme.echeanceLe.getTime(), MAINTENANT.getTime() + 5 * 60_000);
  // Un brouillon expiré redevient « en attente » dès sa modification.
  assert.equal(etatBrouillon({ statut: 'en_attente', echeanceLe: m.echeanceLe }, MAINTENANT), 'en_attente');
});

test('modification : tracée (qui, quand, ancien et nouveau total), les précédentes gardées ; total inchangé = pas d’alerte de total', () => {
  const premiere = modifier();
  assert.deepEqual(premiere.corps.modifications, [
    { le: MAINTENANT.toISOString(), par: 'Nadia', ancienTotalCentimes: ANCIEN_TOTAL, totalCentimes: NOUVEAU_TOTAL },
  ]);
  const seconde = modifier(premiere.corps.modifications);
  assert.equal(seconde.corps.modifications.length, 2);
  const meme = apresModification({
    saisie: NOUVELLE_SAISIE,
    calcule: NOUVEAU_CALCUL,
    langue: 'fr',
    par: 'Nadia',
    ancien: { totalCentimes: NOUVEAU_TOTAL },
    maintenant: MAINTENANT,
    aujourdhui: '2026-12-13',
  });
  assert.equal(meme.totalModifie, false);
});
