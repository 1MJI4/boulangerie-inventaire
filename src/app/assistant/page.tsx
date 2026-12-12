'use client';

// src/app/assistant/page.tsx
// Assistant du manager (12/12/2026) — profil Manager. Assistant absent du serveur
// (clé non configurée) : l'entrée n'apparaît nulle part ; la page ouverte quand
// même le dit, avec la sortie vers le formulaire de brouillon habituel.

import { Alerte, Bouton, Chargement, Entete, LienBouton } from '@/components/ui';
import { useProfil } from '@/components/ProfilAppareil';
import { useAppareilManager } from '@/components/AppareilManager';
import { EcranAssistant } from '@/components/assistant/EcranAssistant';
import { useDisponibiliteAssistant } from '@/components/assistant/useAssistantDisponible';
import { signaler } from '@/domaine/messages';

export default function PageAssistant() {
  const disponibilite = useDisponibiliteAssistant();
  const { profil, ouvrirSelecteur } = useProfil();
  const { etat: appareil } = useAppareilManager();
  if (disponibilite === 'inconnu') return <Chargement />;
  // Réponse illisible (réseau) : l'écran s'ouvre, la demande dira elle-même ce qui ne va pas.
  if (disponibilite !== 'non') return <EcranAssistant />;
  // Profil Manager sur un appareil que le serveur ne reconnaît pas : le même refus que l'écran, avec sa sortie.
  if (profil === 'manager' && appareil === 'non') {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <Entete titre="Assistant" />
        <Alerte>{signaler('ERR_ASSISTANT_RESERVE_MANAGER', {}).message}</Alerte>
        <Bouton variante="principal" onClick={ouvrirSelecteur} className="w-full sm:w-auto">
          Choisir le profil Manager
        </Bouton>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Entete titre="Assistant" />
      <Alerte>{signaler('ERR_ASSISTANT_INDISPONIBLE', {}).message}</Alerte>
      <LienBouton href="/brouillons/nouveau" variante="principal" className="w-full sm:w-auto">
        Ouvrir le formulaire
      </LienBouton>
    </div>
  );
}
