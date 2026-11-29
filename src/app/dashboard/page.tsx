'use client';

// src/app/dashboard/page.tsx
//
// Tableau de bord du manager. La question de l'écran : « quoi produire ? ».
// Refonte du 29/11/2026 (propriétaire : l'ancien écran et l'historique des
// prévisions racontaient chaque soir sans aider à décider ; celui-ci les
// remplace tous les deux).
//
//   1. En haut, un chiffre par rayon : le reste moyen par soir compté.
//   2. Au centre, chaque produit rangé dans un verdict, sur les derniers soirs
//      comptés : reste chaque soir · presque toujours vide · irrégulier.
//   3. Au toucher, la fiche du produit : ses restes soir par soir, et
//      « prévu / resté » quand une prévision existe.
//
// La production n'est jamais saisie : rien ici ne s'appuie dessus. Un produit
// pas compté reste un point ou un tiret, jamais un zéro ; un jour fermé n'est
// pas « pas encore compté ». Aucun calcul ici : tout vient de
// `src/domaine/decisionsRestes.ts`.

import { dateDuJour, decalerJours } from '@/lib/dateProduction';
import {
  FENETRE_SOIRS_COMPTES,
  MIN_SOIRS_POUR_VERDICT,
  deciderProduits,
  decouperFenetres,
  etatsDesJours,
  historiqueDuProduit,
  resumerRayon,
  soirsComptes,
  type ComptageSoir,
  type DecisionProduit,
  type EtatJour,
  type ResumeRayon,
  type Verdict,
} from '@/domaine/decisionsRestes';
import type { JourFerme } from '@/domaine/calendrier';
import { trierCategories } from '@/lib/postes';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

/** Une ligne telle que la renvoie /api/inventaires. */
interface Inventaire {
  dateInventaire: string;
  quantiteRestante: number | null;
  quantitePrevue: number | null;
  plateauCommandes?: number | null;
  pasSorti?: boolean | null;
  /** 'kg' : quantités en grammes (LOI 2). */
  unite?: string | null;
  produit: { id: number; nom: string; categorie: string };
}

/** Ce que le domaine a besoin de savoir d'une ligne d'inventaire. */
const versComptage = (inv: Inventaire): ComptageSoir => ({
  date: String(inv.dateInventaire).slice(0, 10),
  produitId: inv.produit.id,
  nom: inv.produit.nom,
  categorie: inv.produit.categorie,
  unite: inv.unite,
  quantiteRestante: inv.quantiteRestante,
  pasSorti: inv.pasSorti,
  quantitePrevue: inv.quantitePrevue,
  plateauCommandes: inv.plateauCommandes,
});

/** Profondeur chargée, pour la fiche d'un produit (chargement, pas une règle). */
const JOURS_CHARGES = 60;
/**
 * La route plafonne à 2000 lignes par appel, soit une quinzaine de jours à ~120
 * produits : on demande les 60 jours par tranches de dates, en parallèle.
 */
const JOURS_PAR_TRANCHE = 10;
const LIGNES_MAX_PAR_APPEL = 2000;
/** Produits montrés d'emblée dans chaque verdict ; le reste se déplie (affichage). */
const NB_PRODUITS_VISIBLES = 6;

/** Les verdicts qui demandent une décision, dans l'ordre de l'écran. */
const VERDICTS: readonly { cle: Verdict; titre: string; conseil: string }[] = [
  { cle: 'reste_chaque_soir', titre: 'Reste chaque soir', conseil: 'En faire moins.' },
  {
    cle: 'presque_toujours_vide',
    titre: 'Presque toujours vide',
    conseil: 'En faire plus ? Un zéro ne dit pas si c’est parti à 11 h ou à 19 h.',
  },
  { cle: 'irregulier', titre: 'Irrégulier', conseil: 'Dépend du jour : touchez un produit pour voir soir par soir.' },
];
const TITRES_VERDICT: Record<Verdict, string> = {
  reste_chaque_soir: 'Reste chaque soir',
  presque_toujours_vide: 'Presque toujours vide',
  irregulier: 'Irrégulier',
  pas_fait: 'Pas fait cette semaine',
  pas_assez_de_soirs: 'Pas assez de soirs comptés',
};

const MANQUE = <span className="text-ink-3">—</span>;

const versDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);
/** « sam. 28 nov. » */
const dateCourte = (iso: string) =>
  versDate(iso).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
/** « sam. 28 nov » : en fin de phrase, le point de l'abréviation ne se double pas. */
const sansPointFinal = (texte: string) => texte.replace(/\.$/, '');
const dateCourteSansPoint = (iso: string) => sansPointFinal(dateCourte(iso));
/** « samedi 28 novembre » */
const dateLongue = (iso: string) =>
  versDate(iso).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Quantité en texte : pièces telles quelles, grammes en kilos (LOI 2). */
const quantiteTexte = (valeur: number, unite?: string | null) =>
  unite === 'kg' ? `${(valeur / 1000).toLocaleString('fr-BE', { maximumFractionDigits: 2 })} kg` : String(valeur);

/** Quantité affichée ; une valeur inconnue est un tiret, jamais un zéro. */
const quantite = (valeur: number | null, unite?: string | null) => (valeur == null ? MANQUE : quantiteTexte(valeur, unite));

/** La phrase sous le nom d'un produit : ce qui justifie son verdict. */
function justification(d: DecisionProduit, nbSoirs: number): string {
  const { avecReste, sortis, pasSortis } = d.comptes;
  switch (d.verdict) {
    case 'reste_chaque_soir':
      return `${quantiteTexte(d.resteMoyen ?? 0, d.unite)} par soir en moyenne`;
    case 'presque_toujours_vide':
      return avecReste === 0 ? `vide les ${sortis} soirs` : `du reste ${pluriel(avecReste, 'soir')} sur ${sortis}`;
    case 'irregulier':
      return `du reste ${pluriel(avecReste, 'soir')} sur ${sortis}`;
    case 'pas_fait':
      return 'à zéro tous les soirs comptés';
    case 'pas_assez_de_soirs':
      return `compté ${pluriel(sortis + pasSortis, 'soir')} sur ${nbSoirs}`;
  }
}

/**
 * Les soirs de la fenêtre en petites barres, un emplacement par jour du calendrier.
 * Barre = reste · trait = zéro · point = pas compté ou pas sorti · case grise = fermé.
 */
function Barres({ jours, decision }: { jours: readonly { date: string; etat: EtatJour }[]; decision: DecisionProduit }) {
  const parDate = new Map(decision.soirs.map((s) => [s.date, s]));
  const max = Math.max(1, ...decision.soirs.map((s) => s.quantite ?? 0));
  return (
    <span aria-hidden className="grid h-8 shrink-0 grid-flow-col auto-cols-[0.5rem] items-end gap-0.5">
      {jours.map((jour) => {
        const soir = parDate.get(jour.date);
        if (jour.etat === 'ferme') return <span key={jour.date} className="h-full rounded-sm bg-ferme-fond" />;
        if (!soir || jour.etat === 'non_compte') return <span key={jour.date} />;
        if (soir.etat === 'reste') {
          return (
            <span
              key={jour.date}
              className="min-h-1 rounded-sm bg-accent"
              style={{ height: `${Math.round(((soir.quantite ?? 0) / max) * 100)}%` }}
            />
          );
        }
        if (soir.etat === 'zero') return <span key={jour.date} className="h-0.5 rounded-sm bg-ink-3" />;
        return <span key={jour.date} className="mb-3 h-1 w-1 justify-self-center rounded-full bg-line-fort" />;
      })}
    </span>
  );
}

/** Les soirs dits à voix haute, pour un lecteur d'écran (les barres sont décoratives). */
const soirsEnMots = (d: DecisionProduit) =>
  d.soirs
    .map((s) => (s.etat === 'reste' || s.etat === 'zero' ? String(s.quantite) : s.etat === 'pas_sorti' ? 'pas sorti' : 'pas compté'))
    .join(', ');

export default function TableauDeBord() {
  const [lignes, setLignes] = useState<ComptageSoir[]>([]);
  const [joursFermes, setJoursFermes] = useState<JourFerme[]>([]);
  const [chargement, setChargement] = useState(true);
  const [echec, setEchec] = useState(false);
  const [incomplet, setIncomplet] = useState(false);
  /** null = tous les rayons (l'arrivée). */
  const [rayon, setRayon] = useState<string | null>(null);
  const [deplies, setDeplies] = useState<ReadonlySet<Verdict>>(new Set());
  const [fiche, setFiche] = useState<DecisionProduit | null>(null);
  const fenetreFiche = useRef<HTMLDialogElement>(null);
  const aujourdhui = dateDuJour();

  useEffect(() => {
    let annule = false;
    (async () => {
      try {
        const fin = dateDuJour();
        const tranches = Array.from({ length: Math.ceil(JOURS_CHARGES / JOURS_PAR_TRANCHE) }, (_, k) => ({
          debut: decalerJours(fin, -(k + 1) * JOURS_PAR_TRANCHE + 1),
          fin: decalerJours(fin, -k * JOURS_PAR_TRANCHE),
        }));
        const reponses = await Promise.all(
          tranches.map(async (t) => {
            const reponse = await fetch(`/api/inventaires?debut=${t.debut}&fin=${t.fin}&limit=${LIGNES_MAX_PAR_APPEL}`);
            const corps: unknown = reponse.ok ? await reponse.json() : null;
            if (!Array.isArray(corps)) throw new Error('comptages illisibles');
            return corps as Inventaire[];
          }),
        );
        if (annule) return;
        // Une tranche pleine a peut-être été coupée par la route : on le dit plutôt que de conclure à tort.
        setIncomplet(reponses.some((r) => r.length >= LIGNES_MAX_PAR_APPEL));
        setLignes(reponses.flat().filter((inv) => inv.produit).map(versComptage));
      } catch {
        if (!annule) setEchec(true);
      } finally {
        if (!annule) setChargement(false);
      }
    })();
    // Jours fermés : une donnée (LOI 3). Sans elle, un jour sans comptage reste « pas compté ».
    fetch('/api/calendrier', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: { joursFermes?: JourFerme[] } | null) => {
        if (!annule && c && Array.isArray(c.joursFermes)) setJoursFermes(c.joursFermes);
      })
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, []);

  const { soirs, fenetres, decisions, rayons } = useMemo(() => {
    const tousLesSoirs = soirsComptes(lignes);
    const f = decouperFenetres(tousLesSoirs);
    const noms = trierCategories([...new Set(lignes.map((l) => l.categorie).filter(Boolean))]);
    return {
      soirs: tousLesSoirs,
      fenetres: f,
      decisions: deciderProduits(lignes, f.fenetre),
      rayons: [null, ...noms].map((nom): ResumeRayon => resumerRayon(lignes, f, nom)),
    };
  }, [lignes]);

  const { fenetre } = fenetres;
  const premierSoir = fenetre[0];
  const dernierSoir = fenetre[fenetre.length - 1];
  // Les barres : un emplacement par jour, du premier au dernier soir de la fenêtre.
  const joursBarres = useMemo(
    () => (premierSoir && dernierSoir ? etatsDesJours(premierSoir, dernierSoir, soirs, joursFermes) : []),
    [premierSoir, dernierSoir, soirs, joursFermes],
  );
  // Depuis le dernier comptage : fermé, ou pas encore compté ?
  const joursDepuis = dernierSoir && dernierSoir < aujourdhui ? etatsDesJours(decalerJours(dernierSoir, 1), aujourdhui, soirs, joursFermes) : [];
  const fermesDansFenetre = joursBarres.filter((j) => j.etat === 'ferme');
  const nonComptesDansFenetre = joursBarres.filter((j) => j.etat === 'non_compte');
  const etatAujourdhui = joursDepuis.find((j) => j.date === aujourdhui)?.etat ?? null;

  const rayonActif = rayon !== null && rayons.some((r) => r.categorie === rayon) ? rayon : null;
  const duRayon = rayonActif === null ? decisions : decisions.filter((d) => d.categorie === rayonActif);
  const parVerdict = (v: Verdict) => duRayon.filter((d) => d.verdict === v);
  const assezDeSoirs = fenetre.length >= MIN_SOIRS_POUR_VERDICT;
  const comparaisonPossible = rayons.some((r) => r.ecart !== null);

  const ouvrirFiche = (d: DecisionProduit) => {
    setFiche(d);
    fenetreFiche.current?.showModal();
  };
  const historique = fiche ? historiqueDuProduit(lignes, fiche.produitId, soirs) : [];
  const avecPrevision = historique.some((s) => s.prevu !== null);

  const ligneProduit = (d: DecisionProduit) => (
    <li key={d.produitId} className="border-t border-line">
      <button
        type="button"
        onClick={() => ouvrirFiche(d)}
        aria-label={`${d.nom}, ${justification(d, fenetre.length)}. Restes soir par soir : ${soirsEnMots(d)}. Ouvrir la fiche.`}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium text-ink">{d.nom}</span>
          <span className="block truncate text-[0.8125rem] text-ink-2">
            {rayonActif === null ? `${d.categorie} · ` : ''}
            {justification(d, fenetre.length)}
          </span>
        </span>
        <Barres jours={joursBarres} decision={d} />
      </button>
    </li>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      {/* ------------------------------------------------------------ Titre */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Tableau de bord</h1>
          <p className="mt-0.5 text-sm text-ink-2">Quoi produire : ce qui reste, soir après soir.</p>
        </div>
        <Link href="/saisie-vendeur" className="inline-flex min-h-11 items-center rounded-2xl bg-accent px-4 text-[15px] font-semibold text-accent-texte">
          Compter le restant
        </Link>
      </div>

      {chargement ? (
        <p className="mt-5 rounded-2xl bg-surface px-4 py-8 text-center text-sm text-ink-2">Chargement des comptages…</p>
      ) : echec ? (
        <p className="mt-5 rounded-2xl bg-surface px-4 py-8 text-center text-sm text-ink-2">
          Les comptages n’ont pas pu être chargés. Vérifiez le réseau puis rouvrez cet écran.
        </p>
      ) : fenetre.length === 0 ? (
        <p className="mt-5 rounded-2xl bg-surface px-4 py-8 text-center text-sm text-ink-2">
          Aucun comptage sur les {JOURS_CHARGES} derniers jours. Le premier comptage du soir apparaîtra ici.
        </p>
      ) : (
        <>
          {/* --------------------------------------------- Sur quels soirs */}
          <p className="mt-4 text-sm text-ink-2">
            {fenetre.length === 1
              ? `Un seul soir compté : ${dateLongue(premierSoir)}.`
              : `Sur les ${fenetre.length} derniers soirs comptés, du ${dateCourte(premierSoir)} au ${dateCourteSansPoint(dernierSoir)}.`}
            {fermesDansFenetre.length > 0 ? ` Fermé : ${sansPointFinal(fermesDansFenetre.map((j) => dateCourte(j.date)).join(', '))}.` : ''}
            {nonComptesDansFenetre.length > 0 ? ` Pas compté : ${sansPointFinal(nonComptesDansFenetre.map((j) => dateCourte(j.date)).join(', '))}.` : ''}
            {etatAujourdhui === 'ferme' ? ' Aujourd’hui : fermé.' : etatAujourdhui === 'non_compte' ? ' Ce soir : pas encore compté.' : ''}
          </p>
          {incomplet ? (
            <p className="mt-1 text-sm text-attention">Trop de lignes pour tout charger : les soirs les plus anciens peuvent manquer.</p>
          ) : null}

          {/* ------------------------------------------- Vue globale : rayons */}
          <section aria-labelledby="titre-rayons" className="mt-3 overflow-hidden rounded-2xl bg-surface">
            <h2 id="titre-rayons" className="px-4 pb-1 pt-3 text-sm text-ink-2">
              Reste moyen par soir, en pièces{comparaisonPossible ? ` · comparé aux ${fenetres.precedente.length} soirs d’avant` : ''}
            </h2>
            <ul className="sm:grid sm:grid-cols-2">
              {rayons.map((r) => {
                const actif = r.categorie === rayonActif;
                return (
                  <li key={r.categorie ?? 'tous'} className="border-t border-line">
                    <button
                      type="button"
                      aria-pressed={actif}
                      onClick={() => setRayon(r.categorie)}
                      className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-1.5 text-left ${
                        actif ? 'bg-accent-doux' : 'hover:bg-surface-2'
                      }`}
                    >
                      <span className={`min-w-0 truncate text-base ${actif ? 'font-semibold text-accent' : 'font-medium text-ink'}`}>
                        {r.categorie ?? 'Tous les rayons'}
                      </span>
                      <span className="flex shrink-0 items-baseline gap-2">
                        {r.ecart !== null ? (
                          // Plus de restes qu'avant : la mauvaise direction.
                          <span className={`chiffres text-sm font-medium ${r.ecart > 0 ? 'text-alerte' : r.ecart < 0 ? 'text-ok' : 'text-ink-2'}`}>
                            {r.ecart === 0 ? '=' : `${r.ecart > 0 ? '+' : '−'}${Math.abs(r.ecart)}`}
                          </span>
                        ) : null}
                        {r.moyenne === null ? (
                          <span className="text-sm text-ink-2">pas compté</span>
                        ) : (
                          <span className="chiffres text-lg font-semibold text-ink">{r.moyenne}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* ------------------------------------------------- Les décisions */}
          {!assezDeSoirs ? (
            <p className="mt-4 rounded-2xl bg-surface px-4 py-4 text-base text-ink">
              {pluriel(fenetre.length, 'soir compté')} sur les {MIN_SOIRS_POUR_VERDICT} qu’il faut pour conseiller. Un seul soir ne dit rien :
              les conseils arriveront après {pluriel(MIN_SOIRS_POUR_VERDICT - fenetre.length, 'comptage')} de plus.
            </p>
          ) : (
            <>
              <p className="mt-4 px-1 text-xs text-ink-2">
                {rayonActif ?? 'Tous les rayons'} · à droite, un soir par emplacement : barre = reste, trait = zéro, point = pas compté
                {fermesDansFenetre.length > 0 ? ', case grise = fermé' : ''}.
              </p>
              {VERDICTS.map(({ cle, titre, conseil }) => {
                const produits = parVerdict(cle);
                const deplie = deplies.has(cle);
                const visibles = deplie ? produits : produits.slice(0, NB_PRODUITS_VISIBLES);
                return (
                  <section key={cle} aria-labelledby={`verdict-${cle}`} className="mt-2 overflow-hidden rounded-2xl bg-surface">
                    <div className="px-4 py-3">
                      <h2 id={`verdict-${cle}`} className="text-lg font-bold tracking-tight text-ink">
                        {titre} <span className="chiffres font-normal text-ink-2">{produits.length}</span>
                      </h2>
                      <p className="text-sm text-ink-2">{conseil}</p>
                    </div>
                    {produits.length === 0 ? (
                      <p className="border-t border-line px-4 py-3 text-sm text-ink-2">Aucun produit ici.</p>
                    ) : (
                      <ul>{visibles.map(ligneProduit)}</ul>
                    )}
                    {produits.length > NB_PRODUITS_VISIBLES ? (
                      <button
                        type="button"
                        aria-expanded={deplie}
                        onClick={() =>
                          setDeplies((avant) => {
                            const apres = new Set(avant);
                            if (!apres.delete(cle)) apres.add(cle);
                            return apres;
                          })
                        }
                        className="min-h-11 w-full border-t border-line px-4 text-left text-[15px] font-semibold text-accent hover:bg-surface-2"
                      >
                        {deplie ? 'Montrer moins' : `Voir les ${produits.length - NB_PRODUITS_VISIBLES} autres`}
                      </button>
                    ) : null}
                  </section>
                );
              })}
            </>
          )}

          {/* ------------------- Repliés : rien à décider, aucune suggestion */}
          {assezDeSoirs && parVerdict('pas_fait').length > 0 ? (
            <details className="mt-2 overflow-hidden rounded-2xl bg-surface">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 text-base font-medium text-ink">
                {TITRES_VERDICT.pas_fait}
                <span className="chiffres ml-2 font-normal text-ink-2">{parVerdict('pas_fait').length}</span>
              </summary>
              <p className="px-4 pb-2 text-sm text-ink-2">À zéro tous les soirs comptés : pas fabriqués ces jours-ci. Ils restent dans la gamme.</p>
              <ul>{parVerdict('pas_fait').map(ligneProduit)}</ul>
            </details>
          ) : null}
          {parVerdict('pas_assez_de_soirs').length > 0 ? (
            <details className="mt-2 overflow-hidden rounded-2xl bg-surface">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 text-base font-medium text-ink">
                {TITRES_VERDICT.pas_assez_de_soirs}
                <span className="chiffres ml-2 font-normal text-ink-2">{parVerdict('pas_assez_de_soirs').length}</span>
              </summary>
              <p className="px-4 pb-2 text-sm text-ink-2">
                Comptés moins de {MIN_SOIRS_POUR_VERDICT} soirs sur les {Math.min(fenetre.length, FENETRE_SOIRS_COMPTES)} : trop peu pour conseiller.
              </p>
              <ul>{parVerdict('pas_assez_de_soirs').map(ligneProduit)}</ul>
            </details>
          ) : null}
        </>
      )}

      {/* ---------------------------------------------- Fiche d'un produit */}
      <dialog
        ref={fenetreFiche}
        aria-labelledby="fiche-titre"
        onClose={() => setFiche(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-xl border-0 bg-transparent p-0 text-ink backdrop:bg-voile"
      >
        {fiche ? (
          <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-3xl bg-surface shadow-xl">
            <div className="flex items-start justify-between gap-3 px-5 pt-4">
              <div className="min-w-0">
                <h2 id="fiche-titre" className="truncate text-lg font-semibold text-ink">
                  {fiche.nom}
                </h2>
                <p className="text-sm text-ink-2">
                  {fiche.categorie} · {TITRES_VERDICT[fiche.verdict]} ({justification(fiche, fenetre.length)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => fenetreFiche.current?.close()}
                className="-mr-2 inline-flex min-h-11 items-center rounded-2xl px-3 text-[15px] font-medium text-ink-2 hover:text-ink"
              >
                Fermer
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain px-5 pb-5 pt-3">
              <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-end gap-x-3 pb-1.5 text-xs text-ink-2">
                <span>Soir{avecPrevision ? ' · prévu, et ce qui est parti' : ''}</span>
                <span className="text-right">Resté</span>
              </div>
              <ul>
                {historique.map((s) => (
                  <li key={s.date} className="grid min-h-11 grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-x-3 border-t border-line py-1.5">
                    <span className="min-w-0">
                      <span className="block truncate text-base text-ink first-letter:uppercase">{dateCourte(s.date)}</span>
                      {s.prevu !== null ? (
                        <span className="chiffres block truncate text-[0.8125rem] text-ink-2">
                          prévu {quantite(s.prevu, fiche.unite)}
                          {s.partis !== null ? <> · environ {quantite(s.partis, fiche.unite)} partis</> : null}
                        </span>
                      ) : null}
                    </span>
                    <span className={`chiffres text-right text-base ${s.etat === 'reste' ? 'font-semibold text-ink' : 'text-ink-2'}`}>
                      {s.etat === 'pas_sorti' ? 'pas sorti' : s.etat === 'non_compte' ? 'pas compté' : quantite(s.quantiteRestante, fiche.unite)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[0.8125rem] text-ink-2">
                {pluriel(historique.length, 'soir compté')} sur les {JOURS_CHARGES} derniers jours.
                {avecPrevision ? ' « Partis » = prévu − resté : une estimation, la production réelle n’est pas saisie.' : ''}
              </p>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
