-- R78 (propriétaire, 30/11/2026) — ligne libre (« Autre demande ») : « Qui fait
-- ce produit ? ». Un ou plusieurs postes (boulanger, atelier, pâtissier), ou
-- « tous » (« Ne sais pas » : va partout), jamais accompagné. Tableau vide = pas
-- répondu : les lignes existantes et les lignes du catalogue, qui suivent la
-- règle d'avant sur les papiers (gâteau → pâtissier, sinon atelier).
-- Additive : aucune donnée réécrite.
ALTER TABLE "LigneCommande" ADD COLUMN "postesLibres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "LigneCommande" ADD CONSTRAINT "LigneCommande_postesLibres_valides"
  CHECK (
    "postesLibres" <@ ARRAY['boulanger', 'atelier', 'patissier', 'tous']::TEXT[]
    AND (NOT ('tous' = ANY ("postesLibres")) OR cardinality("postesLibres") = 1)
  );
