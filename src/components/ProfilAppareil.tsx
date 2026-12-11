'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useMemoireLocale } from '@/lib/memoireLocale';
import { usePathname } from 'next/navigation';
import { DEFINITIONS, PROFILS, estProfil, type Profil } from '@/lib/profils';
import { estPageCliente } from '@/lib/auth/chemins';
import { nomDeclare } from '@/lib/auth/identite';
import { codeRequisPourProfil, doitRedemanderCode, etatApresCodeRetenu } from '@/lib/appareilManager';
import { FournisseurAppareilManager, useAppareilManager } from './AppareilManager';

type ContexteProfil = {
  profil: Profil | null;
  prete: boolean;
  definir: (profil: Profil) => void;
  ouvrirSelecteur: () => void;
};

const Contexte = createContext<ContexteProfil>({
  profil: null,
  prete: false,
  definir: () => {},
  ouvrirSelecteur: () => {},
});

export const useProfil = () => useContext(Contexte);

export function FournisseurProfil({ children }: { children: React.ReactNode }) {
  const [brut, enregistrer, prete] = useMemoireLocale<string | null>(
    'boulangerie:profil-appareil',
    null
  );
  const [selecteurOuvert, setSelecteurOuvert] = useState(false);
  // Page ouverte par un client sur son téléphone : jamais de « À qui sert cette tablette ? ».
  const pageCliente = estPageCliente(usePathname());

  const profil = estProfil(brut) ? brut : null;

  const definir = useCallback(
    (suivant: Profil) => {
      enregistrer(suivant);
      setSelecteurOuvert(false);
    },
    [enregistrer]
  );

  const valeur = useMemo(
    () => ({ profil, prete, definir, ouvrirSelecteur: () => setSelecteurOuvert(true) }),
    [profil, prete, definir]
  );

  return (
    <FournisseurAppareilManager profil={profil}>
      <Contexte.Provider value={valeur}>
        {children}
        <FenetresProfil
          profil={profil}
          visible={prete && !pageCliente}
          selecteurOuvert={selecteurOuvert}
          definir={definir}
          fermer={() => setSelecteurOuvert(false)}
        />
      </Contexte.Provider>
    </FournisseurAppareilManager>
  );
}

/** Choix du profil, et fenêtre « plus reconnu » de l'appareil manager. */
function FenetresProfil({
  profil,
  visible,
  selecteurOuvert,
  definir,
  fermer,
}: {
  profil: Profil | null;
  visible: boolean;
  selecteurOuvert: boolean;
  definir: (profil: Profil) => void;
  fermer: () => void;
}) {
  const { etat, retenuIci } = useAppareilManager();
  if (!visible) return null;
  // L'appareil du manager n'est plus reconnu par le serveur : code redemandé, au premier plan.
  if (doitRedemanderCode(profil, retenuIci, etat)) {
    return <SelecteurProfil key="plus-reconnu" plusReconnu profilActuel={profil} onChoisir={definir} />;
  }
  // Premier démarrage : on demande à qui sert cette tablette.
  if (profil === null || selecteurOuvert) {
    return (
      <SelecteurProfil
        key="selecteur"
        profilActuel={profil}
        onChoisir={definir}
        onFermer={profil ? fermer : undefined}
      />
    );
  }
  return null;
}

function SelecteurProfil({
  profilActuel,
  onChoisir,
  onFermer,
  plusReconnu = false,
}: {
  profilActuel: Profil | null;
  onChoisir: (profil: Profil) => void;
  onFermer?: () => void;
  /** L'appareil était retenu comme celui du manager et ne l'est plus : code redemandé. */
  plusReconnu?: boolean;
}) {
  const {
    etat,
    prenom,
    definirPrenom,
    marquerRetenu,
    rafraichir,
    noterEtat,
    fermetureARefaire,
    fermerAppareilManager,
    oublierFermeture,
  } = useAppareilManager();
  const [codeDemande, setCodeDemande] = useState<Profil | null>(plusReconnu ? 'manager' : null);
  const [code, setCode] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [verification, setVerification] = useState(false);
  // Profil quitté pendant la fermeture de l'appareil manager (2 s au plus).
  const [enCours, setEnCours] = useState<Profil | null>(null);
  // Écran du code ouvert : numéro de la demande. « Valider » ou « Retour » le
  // change, et une réponse « oui » arrivée trop tard n'a plus d'effet.
  const demandeCode = useRef(0);
  // « Cet appareil est-il votre iPhone ou votre Mac ? » — « Non » par défaut.
  const [appareilPerso, setAppareilPerso] = useState(plusReconnu);
  const [prenomSaisi, setPrenomSaisi] = useState(prenom);
  const prenomManquant = appareilPerso && !nomDeclare(prenomSaisi);
  // Appareil plus reconnu : le profil « manager » ne compte plus comme acquis.
  const profilAcquis = plusReconnu ? null : profilActuel;

  const choisir = async (profil: Profil) => {
    if (enCours) return;
    setErreur(null);
    // Quitter le profil Manager referme l'accès gérant et l'appareil manager.
    // Hors réseau, on change quand même de profil : le cookie expirera.
    if (profilActuel === 'manager' && profil !== 'manager') {
      // Fermeture attendue 2 s au plus, jamais annulée : sans réponse du serveur,
      // elle est retentée et le code sera exigé pour revenir au profil Manager.
      setEnCours(profil);
      await fermerAppareilManager();
      setEnCours(null);
      onChoisir(profil);
      return;
    }
    // Seule l'élévation est protégée : passer de vendeur à pâtissier est libre,
    // c'est un changement de poste, pas une prise de pouvoir.
    if (!codeRequisPourProfil(profil, profilAcquis, 'inconnu')) {
      onChoisir(profil);
      return;
    }
    // L'écran du code s'affiche tout de suite (aucune attente sur une tablette).
    const numero = ++demandeCode.current;
    setCodeDemande(profil);
    setCode('');
    // Fermeture pas encore confirmée : le code est exigé, inutile de demander.
    if (fermetureARefaire) return;
    // Le serveur reconnaît peut-être cet appareil (mémoire locale effacée par Safari) :
    // si sa réponse fraîche « oui » arrive avant « Valider », on entre sans code.
    const frais = await rafraichir();
    if (numero !== demandeCode.current) return;
    if (!codeRequisPourProfil(profil, profilAcquis, frais, fermetureARefaire)) {
      demandeCode.current++;
      marquerRetenu(true);
      setCodeDemande(null);
      onChoisir(profil);
    }
  };

  const retour = () => {
    demandeCode.current++;
    setCodeDemande(null);
  };

  const verifier = async () => {
    if (!codeDemande || !code.trim() || prenomManquant || verification) return;
    // L'utilisateur a validé : une réponse « oui » arrivée après n'a plus d'effet.
    demandeCode.current++;
    setVerification(true);
    setErreur(null);
    try {
      const reponse = await fetch('/api/gestion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, appareilManager: appareilPerso }),
      });
      const donnees = await reponse.json();
      if (!donnees.valide) {
        setErreur(donnees.erreur ?? 'Code incorrect.');
        return;
      }
      // Le POST vient de poser (ou d'effacer) le cookie manager : plus rien à refermer.
      oublierFermeture();
      // La réponse fait foi : le serveur peut refuser de retenir l'appareil.
      let retenu = donnees.appareilManager === true;
      if (retenu) {
        definirPrenom(nomDeclare(prenomSaisi));
        // Cookie refusé par le navigateur (« non ») : on ne le croit pas retenu,
        // sinon la fenêtre « plus reconnu » reviendrait aussitôt. GET sans réponse :
        // on se fie au POST, la fenêtre se ferme (le toucher a un effet visible).
        const etatFinal = etatApresCodeRetenu(await rafraichir());
        noterEtat(etatFinal);
        retenu = etatFinal === 'oui';
      }
      marquerRetenu(retenu);
      onChoisir(codeDemande);
    } catch {
      setErreur('Vérification impossible. Réessayez.');
    } finally {
      setVerification(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ground/95 p-4 backdrop-blur">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-transparent bg-surface p-6 shadow-lg">
        {codeDemande ? (
          <>
            <h2 className="text-lg font-semibold text-ink">Profil manager</h2>
            <p className="mt-1.5 text-sm text-ink-2 text-pretty">
              {plusReconnu
                ? "Cet appareil n'est plus reconnu comme manager. Saisissez le code pour continuer."
                : 'Ce profil donne accès aux prévisions, au catalogue produits et aux statistiques.'}
            </p>

            <input
              type="password"
              // Code gérant en chiffres (21/10/2026) : pavé numérique de la tablette.
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void verifier()}
              placeholder="Code de gestion"
              aria-label="Code de gestion"
              autoFocus
              className="mt-5 h-12 w-full rounded-xl border border-transparent bg-surface-2 px-3 text-base text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
            />

            {erreur ? <p className="mt-2 text-sm text-alerte">{erreur}</p> : null}

            {/* Appareil manager sans code (11/12/2026) : l'iPhone ou le Mac du manager est retenu. */}
            <p className="mt-5 text-sm text-ink text-pretty">
              Cet appareil est-il <strong>votre</strong> iPhone ou <strong>votre</strong> Mac ?
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { valeur: false, libelle: 'Non, une tablette du magasin' },
                { valeur: true, libelle: "Oui, c'est le mien" },
              ].map((choix) => {
                const actif = appareilPerso === choix.valeur;
                return (
                  <button
                    key={String(choix.valeur)}
                    type="button"
                    aria-pressed={actif}
                    onClick={() => setAppareilPerso(choix.valeur)}
                    className={`min-h-11 rounded-xl border px-4 py-2 text-left text-sm font-medium transition-colors ${
                      actif
                        ? 'border-transparent bg-accent-doux text-accent'
                        : 'border-line text-ink hover:bg-surface-2'
                    }`}
                  >
                    {choix.libelle}
                  </button>
                );
              })}
            </div>

            {appareilPerso ? (
              <>
                <input
                  type="text"
                  autoComplete="given-name"
                  autoCapitalize="words"
                  value={prenomSaisi}
                  onChange={(e) => setPrenomSaisi(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void verifier()}
                  placeholder="Votre prénom"
                  aria-label="Votre prénom"
                  className="mt-3 h-12 w-full rounded-xl border border-transparent bg-surface-2 px-3 text-base text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
                />
                {prenomManquant ? (
                  <p className="mt-2 text-sm text-ink-2">Écrivez votre prénom.</p>
                ) : null}
              </>
            ) : null}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => void verifier()}
                disabled={verification || !code.trim() || prenomManquant}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-white hover:bg-accent-fort disabled:opacity-60"
              >
                {verification ? 'Vérification…' : 'Valider'}
              </button>
              <button
                type="button"
                onClick={retour}
                className="inline-flex min-h-11 items-center rounded-xl border border-transparent bg-segment-fond px-4 text-sm text-ink hover:bg-surface-2"
              >
                Retour
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-ink">
              {profilActuel ? 'Changer de profil' : 'Qui utilise cette tablette ?'}
            </h2>
            <p className="mt-1.5 text-sm text-ink-2 text-pretty">
              {profilActuel
                ? 'Le profil ne concerne que cet appareil.'
                : 'Cet appareil n’affichera que les écrans du poste choisi. Le réglage est retenu, il n’y a rien à ressaisir ensuite.'}
            </p>

            <ul className="mt-5 space-y-2">
              {PROFILS.map((p) => {
                const definition = DEFINITIONS[p];
                const actuel = p === profilAcquis;
                const verifie = enCours === p;
                return (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => void choisir(p)}
                      disabled={enCours !== null}
                      aria-busy={verifie}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors disabled:opacity-60 ${
                        actuel
                          ? 'border-transparent bg-accent-doux'
                          : 'border-line hover:bg-line-fort/20 hover:bg-surface-2'
                      }`}
                    >
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-medium ${actuel ? 'text-accent' : 'text-ink'}`}
                        >
                          {definition.libelle}
                          {actuel ? ' — profil actuel' : ''}
                        </span>
                        <span className="block text-xs text-ink-2 text-pretty">
                          {definition.description}
                        </span>
                      </span>
                      {verifie ? (
                        <span className="shrink-0 text-xs text-ink-2">Vérification…</span>
                      ) : codeRequisPourProfil(p, profilAcquis, etat, fermetureARefaire) ? (
                        <span className="shrink-0 text-xs text-ink-3">code requis</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>

            {onFermer ? (
              <button
                type="button"
                onClick={onFermer}
                className="mt-4 text-sm text-ink-3 underline underline-offset-2 hover:text-ink-2"
              >
                Annuler
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
