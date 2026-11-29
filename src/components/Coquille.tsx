'use client';

// La coquille de l'application (barre du haut, onglets, alertes) entoure tous
// les écrans des employés. Une page ouverte par un CLIENT sur son propre
// téléphone (dépôt de photo) n'en montre rien : ni navigation, ni profil.

import { usePathname } from 'next/navigation';
import { BarreNavigation } from '@/components/BarreNavigation';
import { BarreOnglets } from '@/components/BarreOnglets';
import { GardienProfil } from '@/components/GardienProfil';
import { Alertes } from '@/components/alertes/Alertes';
import { SuiviImpression } from '@/components/SuiviImpression';
import { estPageCliente } from '@/lib/auth/chemins';

export function Coquille({ children }: { children: React.ReactNode }) {
  const chemin = usePathname();
  if (estPageCliente(chemin)) {
    return <main className="mx-auto min-h-dvh max-w-md px-5 py-8">{children}</main>;
  }
  return (
    <>
      <BarreNavigation />
      <main className="mx-auto max-w-5xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-4 sm:pt-8">
        <GardienProfil>{children}</GardienProfil>
      </main>
      <BarreOnglets />
      <SuiviImpression />
      <Alertes />
    </>
  );
}
