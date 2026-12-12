-- Assistant du manager (propriétaire, 12/12/2026, conception §8.1) — une ligne par
-- demande, SANS donnée client (ni nom, ni téléphone, ni texte de la discussion).
-- AJOUT SIMPLE, NON DESTRUCTIF : nouvelle table, aucune donnée réécrite.
-- Retour arrière : DROP TABLE "DemandeAssistant";
CREATE TABLE "DemandeAssistant" (
    "id" SERIAL NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appareil" TEXT NOT NULL,
    "genre" TEXT NOT NULL,
    "resume" JSONB NOT NULL,
    "libellesLibres" TEXT[],
    "issue" TEXT,
    "champsCorriges" TEXT[],
    "issueLe" TIMESTAMP(3),
    "fournisseur" TEXT NOT NULL,
    "modele" TEXT NOT NULL,
    "unitesEntree" INTEGER NOT NULL DEFAULT 0,
    "unitesSortie" INTEGER NOT NULL DEFAULT 0,
    "tours" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DemandeAssistant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DemandeAssistant_appareil_creeLe_idx" ON "DemandeAssistant"("appareil", "creeLe");
CREATE INDEX "DemandeAssistant_creeLe_idx" ON "DemandeAssistant"("creeLe");

-- Genre de la demande : liste fermée (ne pas en inventer d'autres ici).
ALTER TABLE "DemandeAssistant" ADD CONSTRAINT "DemandeAssistant_genre_valide"
  CHECK ("genre" IN ('brouillon', 'question', 'hors_portee', 'echec', 'produit', 'prix', 'autre'));

-- Issue : NULL = sans suite (le manager n'a rien touché).
ALTER TABLE "DemandeAssistant" ADD CONSTRAINT "DemandeAssistant_issue_valide"
  CHECK ("issue" IS NULL OR "issue" IN ('confirmee', 'confirmee_corrigee', 'abandonnee', 'remplacee', 'hors_portee'));

-- Compteurs d'usage : jamais négatifs.
ALTER TABLE "DemandeAssistant" ADD CONSTRAINT "DemandeAssistant_unites_positives"
  CHECK ("unitesEntree" >= 0 AND "unitesSortie" >= 0 AND "tours" >= 0);

-- Securite (rappel de 20261015130000) : RLS sur toute nouvelle table, aucun
-- droit pour les roles publics de Supabase (bloc saute hors Supabase).
ALTER TABLE "DemandeAssistant" ENABLE ROW LEVEL SECURITY;
DO $revoke$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "DemandeAssistant" FROM %I', r);
      EXECUTE format('REVOKE ALL ON SEQUENCE "DemandeAssistant_id_seq" FROM %I', r);
    END IF;
  END LOOP;
END
$revoke$;
