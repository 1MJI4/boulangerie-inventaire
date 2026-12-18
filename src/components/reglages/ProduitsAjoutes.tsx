'use client';

// src/components/reglages/ProduitsAjoutes.tsx
//
// Onglet « Produits » des réglages : le manager ajoute un produit simple ou un
// gâteau, change un prix (valable dès demain), retire ou remet un produit ou une
// taille, ajoute une taille ou un prix par personne à un gâteau, corrige un nom.
// Tous les prix s'affichent tels que la route les renvoie (jamais recalculés).
// Toute fenêtre s'ouvre PAR-DESSUS la page (voir Fenetre.tsx). Les fiches
// importées du tarif n'apparaissent pas dans cette liste : leur prix (comme celui
// de tout produit du catalogue de commande) se change dans la section « Prix du
// tarif » montée EN HAUT de l'onglet (PrixDuTarif.tsx, R81) ; ni renommer ni
// retirer. Les deux listes se relisent l'une l'autre après une modification.
// Fiche de l'assistant du manager (`assistant`) : la fenêtre voulue s'ouvre d'emblée, PRÉREMPLIE
// (formulaire, nom proposé) ; les prix dictés y restent « à confirmer ». Si elle ne peut pas
// aboutir (produit introuvable, déjà dans cet état), un message est posé par-dessus la page. À
// l'enregistrement, l'issue de la demande est notée (`suiteAssistant.ts`) ; aucune écriture n'a lieu
// sans le prénom du manager, signé dans la fenêtre.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bouton, Carte, Chargement, Puce } from '@/components/ui';
import {
  fenetreProduit,
  formGateauDepuis,
  formSimpleDepuis,
  issueReglage,
  saisieGateau,
  saisieSimple,
  type PreremplissageReglage,
} from '@/components/assistant/preremplissageReglage';
import { Signalement } from '@/components/signalement';
import type { Echec } from '@/domaine/resultat';
import { accesPerdu, ecrireProduit, lireProduits, type ListeProduits, type ProduitAjouteVue } from './apiProduits';
import type { Doublon } from './Fenetre';
import { FenetreGateau } from './FenetreGateau';
import { FenetreMessage } from './FenetreMessage';
import { FenetreConfirmer, FenetreNom, FenetreParPersonne, FenetrePrix, FenetreTaille, texteDuPrix } from './FenetreModification';
import { FenetreProduitSimple } from './FenetreProduitSimple';
import { PrixDuTarif } from './PrixDuTarif';
import { TaillesGateaux } from './TaillesGateaux';
import {
  actionsLigne,
  actionsProduit,
  refusProduitAjouteIntrouvable,
  sortieDoublon,
  verdictActionProduit,
  type FormGateau,
  type FormSimple,
  type RefusOuverture,
} from './formulaireAjout';
import { noterIssueAssistant, reglageFait } from './suiteAssistant';

type Ouverte =
  | { genre: 'simple'; depart?: FormSimple }
  | { genre: 'gateau'; depart?: FormGateau }
  | { genre: 'prix'; produit: ProduitAjouteVue; ligne: ProduitAjouteVue['prix'][number] }
  | { genre: 'taille'; produit: ProduitAjouteVue }
  | { genre: 'parPersonne'; produit: ProduitAjouteVue }
  | { genre: 'nom'; produit: ProduitAjouteVue; nomPropose?: string }
  | { genre: 'etat'; produit: ProduitAjouteVue; retirer: boolean; taille?: number };

export function ProduitsAjoutes({
  onAccesPerdu: accesPerduParent,
  assistant = null,
  onAssistantTraite,
}: {
  onAccesPerdu: () => void;
  /** Fiche de réglage de l'assistant (relue de la mémoire de session par la page) : ouvre la bonne fenêtre, préremplie. */
  assistant?: PreremplissageReglage | null;
  /** La fiche a été prise en compte (fenêtre ou message ouvert) : la page ne la rejoue pas si l'onglet se rouvre. */
  onAssistantTraite?: () => void;
}) {
  // La page passe une fonction neuve à chaque affichage : on la garde dans une
  // référence pour que le chargement ne se relance pas à chaque fois.
  const parent = useRef(accesPerduParent);
  useEffect(() => {
    parent.current = accesPerduParent;
  });
  const onAccesPerdu = useCallback(() => parent.current(), []);
  const traite = useRef(onAssistantTraite);
  useEffect(() => {
    traite.current = onAssistantTraite;
  });

  const [liste, setListe] = useState<ListeProduits | null>(null);
  const [echec, setEchec] = useState<Echec | null>(null);
  const [fenetre, setFenetre] = useState<Ouverte | null>(null);
  const [surligne, setSurligne] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const remiseEnCours = useRef(false);
  const assistantTraite = useRef<number | null>(null);
  /** Fiche de l'assistant dont la fenêtre est ouverte : sa demande et ce qui était prérempli (pour noter l'issue). */
  const [viaAssistant, setViaAssistant] = useState<{ demandeId: number; depart: unknown; suggestion: number | null } | null>(null);
  const [message, setMessage] = useState<RefusOuverture | null>(null);
  // Relit « Prix du tarif » après toute modification faite dans cette liste (prix, taille, nom, retrait…).
  const [versionTarif, setVersionTarif] = useState(0);

  const charger = useCallback(async () => {
    const r = await lireProduits();
    if (r.ok) {
      setListe(r.donnees);
      setEchec(null);
    } else if (accesPerdu(r.code)) onAccesPerdu();
    else setEchec(r);
  }, [onAccesPerdu]);

  useEffect(() => {
    let annule = false;
    (async () => {
      await Promise.resolve();
      if (!annule) await charger();
    })();
    return () => {
      annule = true;
    };
  }, [charger]);

  // Le produit touché est mis en évidence et ramené sous les yeux, quelques secondes.
  useEffect(() => {
    if (!surligne) return;
    document.getElementById(`produit-${surligne}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const t = setTimeout(() => setSurligne(null), 4000);
    return () => clearTimeout(t);
  }, [surligne, liste]);

  /** Fenêtre fermée sans enregistrer : une fiche de l'assistant est notée « abandonnée ». */
  const fermerFenetre = () => {
    if (viaAssistant) {
      noterIssueAssistant(viaAssistant.demandeId, 'abandonnee', viaAssistant.suggestion);
      setViaAssistant(null);
    }
    setFenetre(null);
  };

  // Fiche de l'assistant « nouveau produit » ou « action sur un produit ajouté » : la fenêtre s'ouvre dès la
  // liste lue, une seule fois par demande. (Prix et taille sont ouverts par leurs propres sections, ci-dessous.)
  useEffect(() => {
    if (!assistant || !liste || assistantTraite.current === assistant.demandeId) return;
    const p = assistant.proposition;
    if (p.genre !== 'produit' && p.genre !== 'action_produit') return;
    assistantTraite.current = assistant.demandeId;
    const id = assistant.demandeId;
    const suggestion = assistant.suggestion ?? null;
    const abandon = (refus: RefusOuverture) => {
      noterIssueAssistant(id, 'abandonnee', suggestion);
      setMessage(refus);
    };
    void Promise.resolve().then(() => {
      traite.current?.();
      if (p.genre === 'produit') {
        if (fenetreProduit(p) === 'simple') {
          const depart = formSimpleDepuis(p, liste.rayons);
          setViaAssistant({ demandeId: id, depart: saisieSimple(depart), suggestion });
          setFenetre({ genre: 'simple', depart });
        } else {
          const depart = formGateauDepuis(p);
          setViaAssistant({ demandeId: id, depart: saisieGateau(depart), suggestion });
          setFenetre({ genre: 'gateau', depart });
        }
        return;
      }
      const produit = liste.produits.find((x) => x.cle === p.produitId || x.prix.some((l) => l.cleCatalogue === p.produitId));
      if (!produit) return abandon(refusProduitAjouteIntrouvable());
      const verdict = verdictActionProduit(produit, p.action, p.parts);
      if (!verdict.ok) return abandon(verdict);
      // Renommer : le nom proposé est ce qui est prérempli (corrigé s'il est retapé) ; les autres actions n'ont rien à corriger.
      setViaAssistant({ demandeId: id, depart: p.action === 'renommer' ? (p.nouveauNom ?? '').trim() : null, suggestion });
      if (p.action === 'renommer') setFenetre({ genre: 'nom', produit, nomPropose: p.nouveauNom ?? undefined });
      else if (p.action === 'retirer' || p.action === 'remettre') setFenetre({ genre: 'etat', produit, retirer: p.action === 'retirer' });
      else setFenetre({ genre: 'etat', produit, retirer: p.action === 'fermer_taille', taille: p.parts ?? undefined });
    });
  }, [assistant, liste]);

  /**
   * `saisie` : ce que le manager a écrit là où l'assistant avait préparé une valeur (comparé au départ pour
   * dire « corrigée ») ; absent, rien n'était prérempli à comparer.
   */
  const fait = (message: string) => (p: ProduitAjouteVue, saisie?: unknown) => {
    if (viaAssistant) {
      reglageFait(viaAssistant.demandeId, saisie === undefined || issueReglage(viaAssistant.depart, saisie) === 'confirmee' ? 'confirmee' : 'confirmee_corrigee', viaAssistant.suggestion);
      setViaAssistant(null);
    }
    setFenetre(null);
    setNote(message);
    setSurligne(p.cle);
    setTimeout(() => setNote(null), 2500);
    setVersionTarif((v) => v + 1);
    void charger();
  };

  /**
   * Bouton d'un refus « existe déjà », limité à ce qui est VRAI : remettre en vente CE produit
   * ajouté (rayon et nom identiques, une seule correspondance), le voir, ou — produit du tarif
   * importé, ou doute — revenir au nom. Jamais d'écriture sur une devinette.
   */
  const doublon: Doublon = {
    libelle: (e) => (e.code === 'ERR_PRODUIT_DEJA_AU_TARIF' && liste ? sortieDoublon(e, liste.produits).libelle : undefined),
    agir: async (e) => {
      const s = sortieDoublon(e, liste?.produits ?? []);
      if (s.genre === 'nom') {
        const champ = document.getElementById('champ-nom');
        champ?.focus();
        champ?.scrollIntoView({ block: 'center' });
        return null;
      }
      if (s.genre === 'voir') {
        fermerFenetre();
        setSurligne(s.produit.cle);
        return null;
      }
      if (remiseEnCours.current) return null; // deux touchers = une seule remise en vente
      remiseEnCours.current = true;
      const r = await ecrireProduit('PATCH', { action: 'remettre', cle: s.produit.cle, type: s.produit.type });
      remiseEnCours.current = false;
      if (r.ok) {
        // Autre action que celle de la fiche (un produit déjà au tarif remis en vente) : issue « corrigée ».
        fait('Remis en vente')(r.donnees, 'remis-en-vente');
        return null;
      }
      if (accesPerdu(r.code)) onAccesPerdu();
      return r;
    },
  };

  // « Prix du tarif » EN HAUT de l'onglet, affiché même pendant le chargement de la liste en dessous.
  // Un prix changé là-haut fait relire cette liste (le « demain » d'un produit ajouté).
  const prixDuTarif = (
    <>
      <PrixDuTarif
        onAccesPerdu={onAccesPerdu}
        onPrixChange={() => void charger()}
        version={versionTarif}
        ouvrir={assistant?.proposition.genre === 'prix' ? { cleCatalogue: assistant.proposition.produitId, prixDicteCentimes: assistant.proposition.prixDicteCentimes } : null}
        demandeId={assistant?.proposition.genre === 'prix' ? assistant.demandeId : null}
        onTraitee={onAssistantTraite}
      />
      <TaillesGateaux
        onAccesPerdu={onAccesPerdu}
        ouvrir={assistant?.proposition.genre === 'taille' ? { cle: assistant.proposition.cle, fermer: assistant.proposition.fermer } : null}
        demandeId={assistant?.proposition.genre === 'taille' ? assistant.demandeId : null}
        onTraitee={onAssistantTraite}
      />
    </>
  );

  if (echec) {
    return (
      <>
        {prixDuTarif}
        <Signalement
          signalement={echec}
          autreSortie={
            <Bouton variante="principal" onClick={() => void charger()}>
              Réessayer
            </Bouton>
          }
        />
      </>
    );
  }
  if (!liste) {
    return (
      <>
        {prixDuTarif}
        <Chargement />
      </>
    );
  }

  const commun = { onAccesPerdu, onFermer: fermerFenetre };
  return (
    <>
      {prixDuTarif}
      <section>
        <h2 className="text-base font-semibold text-ink">Produits ajoutés par le manager</h2>
        <p className="mb-3 mt-0.5 text-sm text-ink-2">
          Un produit ajouté ici est proposé à la commande tout de suite. Son prix peut se changer (dès demain), le produit se retire et se remet en vente. Le prix de tout produit se change aussi dans « Prix du tarif », ci-dessus ; le nom d’un produit du tarif importé ne se change pas ici, et il ne se retire pas ici.
        </p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Bouton variante="principal" className="min-h-12" onClick={() => setFenetre({ genre: 'simple' })}>
            + Produit simple
          </Bouton>
          <Bouton variante="principal" className="min-h-12" onClick={() => setFenetre({ genre: 'gateau' })}>
            + Gâteau
          </Bouton>
          {note ? <Puce ton="ok">{note}</Puce> : null}
        </div>

        <div className="grid gap-2">
          {liste.produits.length === 0 ? (
            <Carte className="p-3">
              <p className="text-base text-ink-2">Aucun produit ajouté pour l’instant.</p>
            </Carte>
          ) : (
            liste.produits.map((p) => {
              const a = actionsProduit(p);
              return (
                <div key={p.cle} id={`produit-${p.cle}`}>
                  <Carte className={`grid gap-2 p-3 ${surligne === p.cle ? 'ring-2 ring-accent' : ''}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`text-base font-semibold ${p.actif ? 'text-ink' : 'text-ink-3'}`}>
                          {p.nom} {p.actif ? null : <Puce ton="attention">retiré</Puce>}
                        </p>
                        <p className="text-sm text-ink-2">{p.type === 'gateau' ? 'Gâteau' : p.rayon} · ajouté par {p.ajoutePar}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {a.ajouterTaille ? <Bouton onClick={() => setFenetre({ genre: 'taille', produit: p })}>Ajouter une taille</Bouton> : null}
                        {a.ajouterParPersonne ? <Bouton onClick={() => setFenetre({ genre: 'parPersonne', produit: p })}>Ajouter un prix par personne</Bouton> : null}
                        {a.corrigerNom ? <Bouton onClick={() => setFenetre({ genre: 'nom', produit: p })}>Corriger le nom</Bouton> : null}
                        <Bouton variante={p.actif ? 'danger' : 'secondaire'} onClick={() => setFenetre({ genre: 'etat', produit: p, retirer: a.retirer })}>
                          {p.actif ? 'Retirer' : 'Remettre'}
                        </Bouton>
                      </div>
                    </div>
                    {p.prix.map((l) => {
                      const al = actionsLigne(p, l);
                      const taillePrix = l.parts;
                      return (
                        <div key={l.cleCatalogue} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2">
                          <span className="min-w-16 text-base text-ink-2">{p.type === 'simple' ? 'Prix' : l.libelle}</span>
                          <span className={`chiffres text-lg font-semibold ${l.actif ? 'text-ink' : 'text-ink-3 line-through'}`}>{texteDuPrix(l.prixCentimes, l.base)}</span>
                          {!l.actif && p.actif ? <Puce ton="attention">retirée</Puce> : null}
                          {l.minimum !== null ? <span className="text-sm text-ink-2">dès {l.minimum} parts</span> : null}
                          {l.prochainPrixCentimes !== null ? (
                            <span className="chiffres text-sm font-semibold text-accent">demain : {texteDuPrix(l.prochainPrixCentimes, l.base)}</span>
                          ) : null}
                          <span className="ml-auto flex flex-wrap gap-1">
                            {taillePrix !== null && (al.retirerTaille || al.remettreTaille) ? (
                              <Bouton
                                variante="discret"
                                aria-label={`${al.retirerTaille ? 'Retirer' : 'Remettre'} la taille de ${taillePrix} parts · ${p.nom}`}
                                onClick={() => setFenetre({ genre: 'etat', produit: p, retirer: al.retirerTaille, taille: taillePrix })}
                              >
                                {al.retirerTaille ? 'Retirer cette taille' : 'Remettre cette taille'}
                              </Bouton>
                            ) : null}
                            {al.changerPrix ? (
                              <Bouton variante="discret" aria-label={`Changer le prix · ${p.nom} ${l.libelle}`} onClick={() => setFenetre({ genre: 'prix', produit: p, ligne: l })}>
                                Changer le prix
                              </Bouton>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </Carte>
                </div>
              );
            })
          )}
        </div>

        {fenetre?.genre === 'simple' ? (
          <FenetreProduitSimple {...commun} rayons={liste.rayons} depart={fenetre.depart} onCree={(p, f) => fait('Ajouté')(p, saisieSimple(f))} doublon={doublon} />
        ) : null}
        {fenetre?.genre === 'gateau' ? (
          <FenetreGateau {...commun} taillesStandard={liste.taillesStandard} depart={fenetre.depart} onCree={(p, f) => fait('Ajouté')(p, saisieGateau(f))} doublon={doublon} />
        ) : null}
        {fenetre?.genre === 'prix' ? <FenetrePrix {...commun} produit={fenetre.produit} ligne={fenetre.ligne} onFait={fait('Prix enregistré')} /> : null}
        {fenetre?.genre === 'taille' ? (
          <FenetreTaille {...commun} produit={fenetre.produit} taillesStandard={liste.taillesStandard} onFait={fait('Taille ajoutée')} />
        ) : null}
        {fenetre?.genre === 'parPersonne' ? (
          <FenetreParPersonne {...commun} produit={fenetre.produit} onFait={fait('Prix par personne ajouté')} onRecharger={() => void charger()} />
        ) : null}
        {fenetre?.genre === 'nom' ? (
          <FenetreNom
            {...commun}
            produit={fenetre.produit}
            nomPropose={fenetre.nomPropose}
            onFait={(p, saisi) => fait('Nom corrigé')(p, viaAssistant === null ? undefined : (saisi ?? '').trim())}
            onRetirer={() => setFenetre({ genre: 'etat', produit: fenetre.produit, retirer: true })}
          />
        ) : null}
        {fenetre?.genre === 'etat' ? (
          <FenetreConfirmer
            key={`etat-${fenetre.taille ?? "produit"}`}
            {...commun}
            produit={fenetre.produit}
            retirer={fenetre.retirer}
            taille={fenetre.taille}
            onFait={fait(fenetre.taille !== undefined ? (fenetre.retirer ? 'Taille retirée' : 'Taille remise') : fenetre.retirer ? 'Retiré' : 'Remis en vente')}
            surDerniereTaille={() => setFenetre({ genre: 'etat', produit: fenetre.produit, retirer: true })}
          />
        ) : null}
        {message ? <FenetreMessage titre={message.titre} message={message.message} bouton={message.bouton} onFermer={() => setMessage(null)} /> : null}
      </section>
    </>
  );
}
