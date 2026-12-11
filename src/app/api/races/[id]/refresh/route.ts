import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getSql, hasDatabase } from "@/lib/db";
import { refreshRace } from "@/lib/live/refresh-race";
import { instantDepart } from "@/lib/paris-time";
import { adresseAppelant, limiterDebit, reponseTropDeRequetes } from "@/lib/rate-limit";
import { schemaIdCourse } from "@/lib/validation";

/**
 * « Relancer l'analyse IA » — relit le PMU pour une course (cotes, parts des
 * mises, non-partants, pronostic gelé) puis fait recalculer la page.
 *
 * Ouvert à tout moment avant le départ. Le PMU n'est interrogé qu'à la cadence
 * partagée avec la boucle planifiée (15 min loin du départ, 10 min entre H-60
 * et H-15, 2 min dans le dernier quart d'heure), quel que soit le nombre de
 * visiteurs : le verrou vit en base
 * (`races.odds_refreshed_at`), pas dans l'instance.
 */

export const dynamic = "force-dynamic";

/** Au-delà, la course n'est pas du jour : rien à relire. */
const MAX_MINUTES_BEFORE = 18 * 60;

/**
 * Régénérations de page déclenchées par un clic alors que le PMU venait d'être
 * relu (par la boucle ou un autre visiteur) : au plus une toutes les 15 s par
 * course et par instance, pour que cent clics ne fassent pas cent rendus.
 */
const lastRevalidation = new Map<string, number>();
const REVALIDATE_GAP_MS = 15_000;
const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limite = limiterDebit(`race-refresh:${adresseAppelant(request)}`, 6, 60_000);
  if (!limite.autorise) return reponseTropDeRequetes(limite);

  let id: string;
  try {
    id = decodeURIComponent((await params).id);
  } catch {
    return NextResponse.json({ error: "Identifiant de course invalide" }, { status: 400, headers: NO_STORE });
  }
  const parsed = schemaIdCourse.safeParse(id);
  // Du corps, seule la date de cote affichée par la page (`shownAt`) est lue :
  // elle dit si la page en cache est plus ancienne que la base.
  const shownAt = await lireDateAffichee(request);
  if (!parsed.success) return NextResponse.json({ error: "Identifiant de course invalide" }, { status: 400, headers: NO_STORE });
  if (!hasDatabase()) return NextResponse.json({ error: "Données indisponibles" }, { status: 503, headers: NO_STORE });

  const raceId = parsed.data;
  const [race] = (await getSql()`
    select race_date::text as race_date, start_time from races where id = ${raceId}
  `) as Array<{ race_date: string; start_time: string }>;
  if (!race) return NextResponse.json({ error: "Course introuvable" }, { status: 404, headers: NO_STORE });

  const depart = instantDepart(race.race_date, race.start_time);
  const minutesToStart = depart ? (depart.getTime() - Date.now()) / 60_000 : NaN;
  if (!(minutesToStart >= -2)) {
    return NextResponse.json({ error: "La course est partie : l'analyse n'est plus relancée." }, { status: 409, headers: NO_STORE });
  }
  if (!(minutesToStart <= MAX_MINUTES_BEFORE)) {
    return NextResponse.json({ error: "Relance possible le jour de la course." }, { status: 409, headers: NO_STORE });
  }

  try {
    const outcome = await refreshRace(raceId, { minutesToStart });
    // Régénérer la page seulement quand le PMU vient d'être relu. Un clic sur
    // une course relue par quelqu'un d'autre régénérait aussi la page : depuis
    // que la page est vraiment en cache, ce chemin permettait à n'importe qui
    // de forcer des rendus complets, donc des lectures Neon. Le verrou en base
    // borne déjà les relectures à la cadence partagée.
    //
    // Mais la boucle planifiée relit aussi le PMU (toutes les 2 min près du
    // départ) sans régénérer la page : le clic tombait alors sur le verrou
    // (`skipped`) et la page restait jusqu'à 1 h en retard, alors que le
    // visiteur lisait « analyse recalculée ». La page est donc aussi régénérée
    // quand la base a des cotes plus récentes que celles qu'elle affiche.
    const [{ odds_refreshed_at }] = (await getSql()`
      select odds_refreshed_at from races where id = ${raceId}
    `) as Array<{ odds_refreshed_at: string | null }>;
    const enBase = odds_refreshed_at ? new Date(odds_refreshed_at).getTime() : NaN;
    const pageEnRetard = Number.isFinite(enBase) && (shownAt === null || enBase > shownAt + 1_000);
    const now = Date.now();
    if (
      (outcome.status === "refreshed" || pageEnRetard) &&
      now - (lastRevalidation.get(raceId) ?? 0) > REVALIDATE_GAP_MS
    ) {
      lastRevalidation.set(raceId, now);
      if (lastRevalidation.size > 500) lastRevalidation.clear();
      revalidatePath(`/races/${raceId}`);
    }
    return NextResponse.json({ ...outcome, oddsRefreshedAt: odds_refreshed_at }, { headers: NO_STORE });
  } catch (cause) {
    console.error("POST /api/races/%s/refresh", raceId, cause instanceof Error ? cause.message : cause);
    return NextResponse.json({ error: "Le PMU ne répond pas, réessayez dans un instant." }, { status: 502, headers: NO_STORE });
  }
}

/** Date (ms) de la cote affichée par la page, `null` si absente ou illisible. */
async function lireDateAffichee(request: Request): Promise<number | null> {
  try {
    const body = (await request.json()) as { shownAt?: unknown };
    if (typeof body?.shownAt !== "string" || body.shownAt.length > 40) return null;
    const ms = Date.parse(body.shownAt);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}
