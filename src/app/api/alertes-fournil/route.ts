// R79 (propriétaire, 03/12/2026) — « Fournil à modifier » : alertes pas encore traitées
// (bandeau du manager, écran et feuille du fournil) et « C'est corrigé ».
// Les alertes sont créées par les commandes (src/lib/serveur/alerteFournil.ts), jamais ici.
import { NextResponse } from 'next/server';
import { exigerRole } from '@/lib/auth/garde';
import { dateIsoValide } from '@/domaine/notifications';
import { listerAlertesFournil, traiterAlertesFournil } from '@/lib/serveur/alerteFournil';

const SANS_STOCK = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const garde = exigerRole(request, 'tablette', 'consulter les alertes du fournil');
  if (!garde.ok) return garde.reponse;
  const journee = new URL(request.url).searchParams.get('journee');
  const alertes = await listerAlertesFournil(dateIsoValide(journee) ? journee : undefined);
  return NextResponse.json({ alertes }, { headers: SANS_STOCK });
}

export async function PATCH(request: Request) {
  const garde = exigerRole(request, 'tablette', 'marquer le fournil comme corrigé');
  if (!garde.ok) return garde.reponse;
  const corps = (await request.json().catch(() => null)) as { ids?: unknown; par?: unknown } | null;
  const ids = Array.isArray(corps?.ids) ? corps.ids.filter((i): i is number => Number.isSafeInteger(i) && (i as number) > 0).slice(0, 100) : [];
  if (ids.length === 0) {
    const message = 'Aucune alerte à marquer. Actualisez la page.';
    return NextResponse.json({ ok: false, message, error: message, erreur: message }, { status: 400, headers: SANS_STOCK });
  }
  const par = String(corps?.par ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const traitees = await traiterAlertesFournil(ids, par);
  return NextResponse.json({ ok: true, traitees }, { headers: SANS_STOCK });
}
