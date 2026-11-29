// src/lib/serveur/adressePublique.ts
//
// Adresse montrée aux CLIENTS dans les liens et les QR codes (dépôt de photo).
// Par défaut, le lien reprend l'adresse où la tablette ouvre l'application —
// aujourd'hui le nom technique du serveur. Pour un lien propre, le gérant
// pointe un nom de domaine vers le serveur et le déclare ici :
//
//   ADRESSE_PUBLIQUE=https://photo.painpatisserie.be     (/etc/pain-patisserie/env)
//
// Réglage du serveur, jamais dans le dépôt. Les tablettes ne changent pas
// d'adresse (ni leur connexion, ni l'imprimante) : seul le lien du client change.

/** L'adresse publique déclarée (« https://… », sans barre finale), ou null si absente ou invalide. */
export function adressePublique(valeur: string | undefined = process.env.ADRESSE_PUBLIQUE): string | null {
  const brut = (valeur ?? '').trim();
  if (brut === '') return null;
  try {
    const url = new URL(brut);
    // Un lien envoyé à un client est toujours en HTTPS, et ne porte ni chemin ni identifiants.
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
    if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return null;
    return url.origin;
  } catch {
    return null;
  }
}
