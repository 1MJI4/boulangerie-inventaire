'use client';

// src/components/assistant/EcranAssistant.tsx
//
// Écran « Assistant » du manager (12/12/2026, conception docs/superpowers/specs/
// 2026-12-11-assistant-manager-design.md §7). Une boîte (texte et jusqu'à 4
// captures), des fiches en réponse (Brouillon, Réglage, Question, « Je ne sais pas faire »),
// et le passage au formulaire de brouillon prérempli, ou à l'écran Réglages → Produits prérempli
// (fiche de réglage : produit, prix, action sur un produit ajouté, taille). RIEN n'est enregistré
// ici : le brouillon se crée dans le formulaire, le réglage dans sa fenêtre, par le manager.
// Propriétaire : `design-ux`.
//
//  - Mémoire : texte, fiches, proposition et confirmations dans la mémoire de
//    SESSION (`etat.ts`) ; les captures, réduites dans le navigateur, restent dans
//    la mémoire de la page (jamais en session, jamais dans l'adresse).
//  - Toute réponse à un geste apparaît à l'endroit des fiches, juste sous le bouton
//    « Envoyer », ou dans la fiche touchée : attente, refus, nouvelle fiche.
//  - Aucun message technique : refus du serveur tels quels (français, LOI 9), avec
//    leur sortie (formulaire habituel, profil Manager, raccourcir, recommencer).

import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alerte, Bouton, Chargement, Entete, LienBouton } from '@/components/ui';
import { useProfil } from '@/components/ProfilAppareil';
import { echecReseau, lireReponse } from '@/components/commande/modele';
import {
  DELAI_CONTROLE_ASSISTANT_MS,
  DELAI_TOTAL_ASSISTANT_MS,
  LIMITE_IMAGES_ASSISTANT,
  LIMITE_TEXTE_ASSISTANT,
  MARGE_ECRAN_ASSISTANT_MS,
  type FicheBrouillon,
  type PropositionBrouillon,
} from '@/domaine/assistant';
import type { FicheReglage, PropositionReglage, SuggestionAjout } from '@/domaine/assistantReglages';
import { signaler } from '@/domaine/messages';
import type { Echec } from '@/domaine/resultat';
import type { FicheAssistant } from '@/assistant/harnais';
import {
  CLE_PREREMPLISSAGE,
  CLE_SESSION_ASSISTANT,
  ETAT_VIDE,
  SEUIL_COMPTEUR_TEXTE,
  appliquerSiCourant,
  apresReponse,
  consigneAvecReponses,
  reponsesAEnvoyer,
  sansFiches,
  basculerConfirmation,
  lireEtat,
  precedentesAEnvoyer,
  type EtatAssistant,
} from './etat';
import { preremplir } from './preremplissage';
import { CLE_PREREMPLISSAGE_REGLAGE, preremplirReglage } from './preremplissageReglage';
import { appliquerModification, type ModificationFiche } from './modification';
import { reduireCapture, type CaptureReduite } from './reduireCapture';
import { FicheBrouillonVue } from './FicheBrouillonVue';
import { FicheReglageVue } from './FicheReglageVue';
import { CarteSuggestionAjout } from './CarteSuggestionAjout';
import { CLE_SUGGESTIONS_REFUSEES, ajouterRefus, cleRefus, cleTypeSuggestion, lireRefus, preremplirSuggestion } from './suggestionAjout';
import { FicheQuestionVue } from './FicheQuestionVue';
import { FicheHorsPorteeVue } from './FicheHorsPorteeVue';
import { oublierDisponibilite } from './useAssistantDisponible';

const FORMULAIRE = '/brouillons/nouveau';
const REGLAGES = '/commandes/reglages';

type ReponseOk = {
  demandeId: number;
  fiches: FicheAssistant[];
  proposition: PropositionBrouillon | null;
  reglage: PropositionReglage | null;
};

type Refus = {
  echec: Echec;
  /** La proposition gardée a été refusée par le serveur : elle est oubliée, la demande est à refaire. */
  recommencer?: boolean;
};

function tropLongue(): Echec {
  return signaler('ERR_ASSISTANT_DEMANDE_TROP_LONGUE', { limiteTexte: LIMITE_TEXTE_ASSISTANT, limiteImages: LIMITE_IMAGES_ASSISTANT }, { champ: 'texte' });
}

/** Le préremplissage d'une fiche remplacée ou écartée (nom, téléphone du client, nom dicté) ne reste pas en mémoire. */
function oublierPreremplissage() {
  try {
    window.sessionStorage.removeItem(CLE_PREREMPLISSAGE);
    window.sessionStorage.removeItem(CLE_PREREMPLISSAGE_REGLAGE);
  } catch {
    /* rien à oublier */
  }
}

/** Suite d'une demande notée sans attendre : une panne ici ne gêne jamais l'écran. */
function noterAbandon(id: number) {
  fetch('/api/assistant', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, issue: 'abandonnee' }),
    keepalive: true,
  }).catch(() => {});
}

export function EcranAssistant() {
  const router = useRouter();
  const { ouvrirSelecteur } = useProfil();
  const idTexte = useId();
  const zoneTexte = useRef<HTMLTextAreaElement>(null);
  const champFichiers = useRef<HTMLInputElement>(null);

  const [etat, setEtat] = useState<EtatAssistant>(ETAT_VIDE);
  const [chargee, setChargee] = useState(false);
  const [captures, setCaptures] = useState<CaptureReduite[]>([]);
  const [reduction, setReduction] = useState(false);
  const [refusCapture, setRefusCapture] = useState<Echec | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<Refus | null>(null);
  // Une seule revérification de la fiche à la fois.
  const [verification, setVerification] = useState(false);
  const verificationEnCours = useRef(false);

  // Mémoire de session : relue au premier affichage (après le rendu du serveur, qui ne la connaît pas)…
  useEffect(() => {
    const t = setTimeout(() => {
      let brut: string | null = null;
      try {
        brut = window.sessionStorage.getItem(CLE_SESSION_ASSISTANT);
      } catch {
        /* navigation privée : on repart de rien */
      }
      setEtat(lireEtat(brut));
      setChargee(true);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // … puis réécrite à chaque changement.
  useEffect(() => {
    if (!chargee) return;
    try {
      window.sessionStorage.setItem(CLE_SESSION_ASSISTANT, JSON.stringify(etat));
    } catch {
      /* gardé au moins pour la page */
    }
  }, [etat, chargee]);

  // Vignettes : adresses locales libérées en quittant la page.
  const capturesCourantes = useRef<CaptureReduite[]>([]);
  useEffect(() => {
    capturesCourantes.current = captures;
  }, [captures]);
  useEffect(() => () => capturesCourantes.current.forEach((c) => URL.revokeObjectURL(c.apercu)), []);

  const envoyer = useCallback(
    /** `reponse` : réponse à une question ou correction ; null pour un « Envoyer » simple. */
    async (reponse: string | null) => {
      if (envoi || verificationEnCours.current) return;
      setRefusCapture(null);
      const texte = etat.texte;
      // Toutes les réponses depuis le dernier « Envoyer » repartent ensemble (voir `etat.ts`).
      const reponses = reponse === null ? [] : reponsesAEnvoyer(etat, reponse);
      const consigne = reponse === null ? null : consigneAvecReponses(reponses);
      if (texte.trim() === '' && captures.length === 0 && consigne === null) {
        setRefus({ echec: signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'discussion' }, { champ: 'texte' }) });
        return;
      }
      if (texte.trim().length + (consigne?.length ?? 0) > LIMITE_TEXTE_ASSISTANT) {
        setRefus({ echec: tropLongue() });
        return;
      }
      setRefus(null);
      setEnvoi(true);
      // Délai total du serveur + une marge : au-delà, l'écran ne reste pas bloqué (refus + « Ouvrir le formulaire »).
      const abandon = new AbortController();
      const minuteur = setTimeout(() => abandon.abort(), DELAI_TOTAL_ASSISTANT_MS + MARGE_ECRAN_ASSISTANT_MS);
      // Les fiches vont être remplacées : leur préremplissage n'a plus lieu d'être.
      oublierPreremplissage();
      try {
        const corps = {
          texte,
          images: captures.map((c) => ({ mediaType: c.mediaType, donneesBase64: c.donneesBase64 })),
          consigne,
          // Correction ou réponse : la proposition de la fiche affichée repart avec la phrase (brouillon OU
          // réglage, jamais les deux).
          ...(consigne !== null ? precedentesAEnvoyer(etat) : { precedente: null, precedenteReglage: null }),
          demandePrecedente: etat.demandeId,
        };
        const r = await lireReponse<ReponseOk>(
          await fetch('/api/assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(corps),
            signal: abandon.signal,
          }),
        );
        if (r.ok) {
          setEtat((e) => apresReponse(e, r.donnees, reponses));
        } else if (r.code === 'ERR_SAISIE_INVALIDE' && (r.champ === 'precedente' || r.champ === 'precedenteReglage')) {
          // Proposition gardée refusée : oubliée, la demande est à refaire depuis la discussion.
          setEtat(sansFiches);
          setRefus({ echec: r, recommencer: true });
        } else {
          // Appareil plus reconnu comme manager : la disponibilité retenue est redemandée.
          if (r.code === 'ERR_ASSISTANT_RESERVE_MANAGER') oublierDisponibilite();
          setRefus({ echec: r });
        }
      } catch {
        if (abandon.signal.aborted) {
          setRefus({ echec: signaler('ERR_ASSISTANT_INDISPONIBLE', {}) });
        } else {
          const e = echecReseau();
          if (!e.ok) setRefus({ echec: e });
        }
      } finally {
        clearTimeout(minuteur);
        setEnvoi(false);
      }
    },
    [envoi, etat, captures],
  );

  /**
   * Un champ rempli ou changé sur la fiche : la proposition modifiée est revérifiée par le serveur
   * (mode contrôle de POST /api/assistant : mêmes règles, SANS IA, sans demande comptée). Rend null
   * si la fiche a été remplacée par la fiche revérifiée, sinon le refus à montrer à côté du champ
   * (la fiche et la valeur saisie restent là, l'ancienne proposition aussi).
   */
  const modifier = async (m: ModificationFiche): Promise<Echec | null> => {
    if (etat.proposition === null || etat.demandeId === null) return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    // Un second geste pendant la vérification ne part pas (les boutons sont aussi grisés).
    if (envoi || verificationEnCours.current) return null;
    verificationEnCours.current = true;
    setVerification(true);
    const envoye = { proposition: etat.proposition, demandeId: etat.demandeId };
    const abandon = new AbortController();
    const minuteur = setTimeout(() => abandon.abort(), DELAI_CONTROLE_ASSISTANT_MS);
    try {
      const r = await lireReponse<ReponseOk>(
        await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            controle: true,
            proposition: appliquerModification(envoye.proposition, m),
            demandePrecedente: envoye.demandeId,
          }),
          signal: abandon.signal,
        }),
      );
      if (r.ok) {
        // Le préremplissage du formulaire est refait à l'ouverture, à partir de la fiche à jour.
        // Une réponse qui ne correspond plus à la fiche affichée n'est pas appliquée.
        setEtat((e) => appliquerSiCourant(e, envoye, r.donnees));
        return null;
      }
      if (r.code === 'ERR_ASSISTANT_RESERVE_MANAGER') oublierDisponibilite();
      return r;
    } catch {
      if (abandon.signal.aborted) return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
      const e = echecReseau();
      return e.ok ? null : e;
    } finally {
      clearTimeout(minuteur);
      verificationEnCours.current = false;
      setVerification(false);
    }
  };

  const ajouterCaptures = async (fichiers: FileList | null) => {
    if (!fichiers || fichiers.length === 0) return;
    setRefusCapture(null);
    const place = LIMITE_IMAGES_ASSISTANT - captures.length;
    const choisis = Array.from(fichiers).slice(0, Math.max(0, place));
    if (fichiers.length > place) setRefusCapture(tropLongue());
    if (choisis.length === 0) return;
    setReduction(true);
    try {
      const reduites: CaptureReduite[] = [];
      for (const f of choisis) {
        const r = await reduireCapture(f);
        if (r.ok) reduites.push(r.donnees);
        else setRefusCapture(r);
      }
      setCaptures((cs) => [...cs, ...reduites].slice(0, LIMITE_IMAGES_ASSISTANT));
    } finally {
      setReduction(false);
    }
  };

  const toucherCapture = () => {
    if (captures.length >= LIMITE_IMAGES_ASSISTANT) {
      setRefusCapture(tropLongue());
      return;
    }
    champFichiers.current?.click();
  };

  const retirerCapture = (index: number) => {
    setRefusCapture(null);
    setCaptures((cs) => {
      const c = cs[index];
      if (c) URL.revokeObjectURL(c.apercu);
      return cs.filter((_, i) => i !== index);
    });
  };

  /** Écrit le préremplissage puis ouvre le formulaire ; sinon le refus à montrer sous les boutons de la fiche. */
  const ouvrirBrouillon = (fiche: FicheBrouillon): Echec | null => {
    // Fiche sans sa demande, ou mémoire de session pleine ou refusée : plutôt qu'un
    // formulaire vide, le refus et la sortie vers le formulaire habituel.
    if (etat.demandeId === null) return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    try {
      window.sessionStorage.setItem(CLE_PREREMPLISSAGE, JSON.stringify(preremplir(etat.demandeId, fiche, etat.confirmes)));
    } catch {
      return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    }
    router.push(`${FORMULAIRE}?assistant=1`);
    return null;
  };

  /** Écrit la fiche de réglage (champs proposés non confirmés retirés) puis ouvre Réglages ; sinon le refus à montrer. */
  const ouvrirReglage = (fiche: FicheReglage): Echec | null => {
    if (etat.demandeId === null) return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    try {
      window.sessionStorage.setItem(CLE_PREREMPLISSAGE_REGLAGE, JSON.stringify(preremplirReglage(fiche, etat.demandeId, etat.confirmes)));
    } catch {
      return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    }
    router.push(`${REGLAGES}?assistant=1`);
    return null;
  };

  /** Cartes « L'ajouter aux produits » fermées par « Non merci » : « demande:rang », mémoire de session. */
  const [refusees, setRefusees] = useState<string[]>([]);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setRefusees(lireRefus(window.sessionStorage.getItem(CLE_SUGGESTIONS_REFUSEES)));
      } catch {
        /* navigation privée : les cartes réapparaissent, sans mal */
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const refuserSuggestion = (rang: number) => {
    if (etat.demandeId === null) return;
    const demandeId = etat.demandeId;
    setRefusees((r) => {
      let brut: string | null = null;
      try {
        brut = window.sessionStorage.getItem(CLE_SUGGESTIONS_REFUSEES);
      } catch {
        /* la carte se ferme au moins pour la page */
      }
      const suite = ajouterRefus(JSON.stringify([...new Set([...r, ...lireRefus(brut)])]), demandeId, rang);
      try {
        window.sessionStorage.setItem(CLE_SUGGESTIONS_REFUSEES, JSON.stringify(suite));
      } catch {
        /* idem */
      }
      return suite;
    });
  };

  /** Écrit le préremplissage « nouveau produit » (même chemin que la fiche de réglage) puis ouvre Réglages ; sinon le refus à montrer. */
  const ouvrirSuggestion = (rang: number, suggestion: SuggestionAjout): Echec | null => {
    if (etat.demandeId === null) return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    try {
      window.sessionStorage.setItem(CLE_PREREMPLISSAGE_REGLAGE, JSON.stringify(preremplirSuggestion(suggestion, rang, etat.demandeId, etat.confirmes)));
    } catch {
      return signaler('ERR_ASSISTANT_INDISPONIBLE', {});
    }
    router.push(`${REGLAGES}?assistant=1`);
    return null;
  };

  const ecarter = () => {
    oublierPreremplissage();
    if (etat.demandeId !== null) noterAbandon(etat.demandeId);
    setRefus(null);
    setEtat(sansFiches);
  };

  const longueur = etat.texte.length;

  return (
    <div className="mx-auto max-w-2xl">
      <Entete
        titre="Assistant"
        sousTitre="Collez la discussion du client, ou écrivez ce que vous voulez. Rien n’est enregistré sans vous."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer(null);
        }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={idTexte} className="mb-1 block text-sm font-medium text-ink">
            Discussion ou consigne
          </label>
          {longueur > SEUIL_COMPTEUR_TEXTE ? (
            <span className={`chiffres text-xs ${longueur > LIMITE_TEXTE_ASSISTANT ? 'font-semibold text-alerte' : 'text-ink-2'}`}>
              {longueur.toLocaleString('fr-BE')} / {LIMITE_TEXTE_ASSISTANT.toLocaleString('fr-BE')}
            </span>
          ) : null}
        </div>
        <textarea
          ref={zoneTexte}
          id={idTexte}
          value={etat.texte}
          onChange={(e) => {
            const texte = e.target.value;
            setEtat((s) => ({ ...s, texte }));
          }}
          rows={7}
          className="w-full rounded-2xl border border-line bg-surface px-3 py-2.5 text-base text-ink"
        />

        {captures.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-3" aria-label="Captures jointes">
            {captures.map((c, i) => (
              <li key={c.apercu} className="flex w-24 flex-col items-center gap-1">
                {/* Vignette locale (adresse blob:) : pas d'optimisation d'image à faire. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.apercu} alt={`Capture ${i + 1}`} className="h-24 w-24 rounded-xl border border-line object-cover" />
                <Bouton type="button" variante="discret" className="min-h-9 w-full px-2 text-sm" onClick={() => retirerCapture(i)}>
                  Retirer
                </Bouton>
              </li>
            ))}
          </ul>
        ) : null}

        <input
          ref={champFichiers}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const fichiers = e.target.files;
            void ajouterCaptures(fichiers).finally(() => {
              // Le même fichier peut être rechoisi après un « Retirer ».
              if (champFichiers.current) champFichiers.current.value = '';
            });
          }}
        />

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Bouton type="button" variante="secondaire" onClick={toucherCapture} disabled={reduction} className="w-full sm:w-auto">
            + Capture d’écran
          </Bouton>
          {reduction ? <span className="text-sm text-ink-2">Préparation des captures…</span> : null}
          <Bouton type="submit" variante="principal" disabled={envoi || reduction || verification} className="w-full sm:ml-auto sm:w-auto">
            Envoyer
          </Bouton>
        </div>
        {refusCapture ? (
          <div className="mt-2">
            <Alerte>{refusCapture.message}</Alerte>
          </div>
        ) : null}
      </form>

      {/* Endroit des fiches : attente, refus et réponses s'affichent ici, sous « Envoyer ». */}
      <div className="mt-5 space-y-3" aria-live="polite">
        {envoi ? (
          <Chargement libelle="L’assistant lit la demande…" />
        ) : (
          <>
            {refus ? (
              <SortieRefus
                refus={refus}
                onRaccourcir={() => zoneTexte.current?.focus()}
                onProfilManager={ouvrirSelecteur}
                onRecommencer={() => void envoyer(null)}
              />
            ) : null}
            {etat.fiches.map((f, i) =>
              f.type === 'brouillon' ? (
                <Fragment key={`${etat.demandeId}-${i}`}>
                  <FicheBrouillonVue
                    fiche={f.fiche}
                    proposition={etat.proposition}
                    confirmes={etat.confirmes}
                    occupe={envoi}
                    onConfirmer={(cle) => setEtat((e) => basculerConfirmation(e, cle))}
                    onModifier={modifier}
                    verification={verification}
                    onProfilManager={ouvrirSelecteur}
                    onOuvrir={() => ouvrirBrouillon(f.fiche)}
                    onCorriger={(phrase) => void envoyer(phrase)}
                    onEcarter={ecarter}
                  />
                  {/* Une fiche gardée d'avant l'étape 4 n'a pas de suggestions : aucune carte. */}
                  {(f.suggestions ?? []).map((s, rang) =>
                    etat.demandeId !== null && refusees.includes(cleRefus(etat.demandeId, rang)) ? null : (
                      <CarteSuggestionAjout
                        key={`suggestion-${etat.demandeId}-${rang}`}
                        suggestion={s}
                        typeConfirme={etat.confirmes.includes(cleTypeSuggestion(rang))}
                        occupe={envoi || verification}
                        onConfirmerType={() => setEtat((e) => basculerConfirmation(e, cleTypeSuggestion(rang)))}
                        onAjouter={() => ouvrirSuggestion(rang, s)}
                        onNonMerci={() => refuserSuggestion(rang)}
                      />
                    ),
                  )}
                </Fragment>
              ) : f.type === 'question' ? (
                <FicheQuestionVue
                  key={`${etat.demandeId}-${i}`}
                  question={f.question}
                  choix={f.choix}
                  occupe={envoi}
                  onRepondre={(reponse) => void envoyer(reponse)}
                />
              ) : f.type === 'hors_portee' ? (
                <FicheHorsPorteeVue key={`${etat.demandeId}-${i}`} information={f.information} chemin={f.chemin} />
              ) : (
                <FicheReglageVue
                  key={`${etat.demandeId}-${i}`}
                  fiche={f.fiche}
                  confirmes={etat.confirmes}
                  occupe={envoi || verification}
                  onConfirmer={(cle) => setEtat((e) => basculerConfirmation(e, cle))}
                  onOuvrir={() => ouvrirReglage(f.fiche)}
                  onCorriger={(phrase) => void envoyer(phrase)}
                  onEcarter={ecarter}
                />
              ),
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Un refus, à l'endroit des fiches, avec sa sortie en un geste. */
function SortieRefus({
  refus,
  onRaccourcir,
  onProfilManager,
  onRecommencer,
}: {
  refus: Refus;
  onRaccourcir: () => void;
  onProfilManager: () => void;
  onRecommencer: () => void;
}) {
  const { echec } = refus;
  let sortie: React.ReactNode;
  if (refus.recommencer) {
    sortie = (
      <Bouton variante="principal" onClick={onRecommencer} className="w-full sm:w-auto">
        Recommencer la demande
      </Bouton>
    );
  } else if (echec.code === 'ERR_ASSISTANT_RESERVE_MANAGER') {
    sortie = (
      <Bouton variante="principal" onClick={onProfilManager} className="w-full sm:w-auto">
        Choisir le profil Manager
      </Bouton>
    );
  } else if (echec.code === 'ERR_ASSISTANT_DEMANDE_TROP_LONGUE' || echec.code === 'ERR_CHAMP_OBLIGATOIRE') {
    sortie = (
      <>
        <Bouton variante="principal" onClick={onRaccourcir} className="w-full sm:w-auto">
          {echec.code === 'ERR_CHAMP_OBLIGATOIRE' ? 'Écrire la demande' : 'Raccourcir la demande'}
        </Bouton>
        <LienBouton href={FORMULAIRE} className="w-full sm:w-auto">
          Ouvrir le formulaire
        </LienBouton>
      </>
    );
  } else {
    // Assistant en panne, plafond du jour, réseau coupé… : le formulaire habituel.
    sortie = (
      <LienBouton href={FORMULAIRE} variante="principal" className="w-full sm:w-auto">
        Ouvrir le formulaire
      </LienBouton>
    );
  }
  return (
    <div className="space-y-2">
      <Alerte>{echec.message}</Alerte>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{sortie}</div>
    </div>
  );
}
