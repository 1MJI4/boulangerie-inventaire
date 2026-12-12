// R80 (propriétaire, 04/12/2026) — « Fermez le garage » : le manager lance la
// demande (POST), les tablettes des vendeurs la lisent (GET) et y répondent par
// « J'ai appuyé » (PATCH). Règles : src/domaine/garage.ts.
import { NextResponse } from 'next/server';
import { exigerRole } from '@/lib/auth/garde';
import { confirmerGarage, demanderFermetureGarage, lireGarage } from '@/lib/serveur/garage';

const SANS_STOCK = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const garde = exigerRole(request, 'tablette', 'consulter l’alerte du garage');
  if (!garde.ok) return garde.reponse;
  return NextResponse.json(await lireGarage(), { headers: SANS_STOCK });
}

export async function POST(request: Request) {
  const garde = exigerRole(request, 'tablette', 'demander de fermer le garage');
  if (!garde.ok) return garde.reponse;
  return NextResponse.json({ ok: true, ...(await demanderFermetureGarage()) }, { headers: SANS_STOCK });
}

export async function PATCH(request: Request) {
  const garde = exigerRole(request, 'tablette', 'répondre à l’alerte du garage');
  if (!garde.ok) return garde.reponse;
  const corps = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = corps?.id;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    const message = 'Alerte introuvable. Actualisez la page.';
    return NextResponse.json({ ok: false, message, error: message, erreur: message }, { status: 400, headers: SANS_STOCK });
  }
  return NextResponse.json({ ok: true, ...(await confirmerGarage(id)) }, { headers: SANS_STOCK });
}
