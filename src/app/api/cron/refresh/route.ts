import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getSql, hasDatabase } from "@/lib/db";
import { cronAuthorized, planCronRefresh, type CronCandidate } from "@/lib/live/cron-plan";
import { refreshRace } from "@/lib/live/refresh-race";
import { pushConfigured, sendPushAlerts } from "@/lib/push/send";

/**
 * PASSAGE PLANIFIÉ — cotes, parts des mises, non-partants et pronostics gelés.
 *
 * Appelé toutes les 15 minutes pendant les réunions par le Worker Cloudflare
 * `kayzen-turf-cron` (workers/turf-cron), avec l'en-tête
 * `Authorization: Bearer <CRON_SECRET>`. Sans `CRON_SECRET` dans Vercel, la
 * route refuse tout (503) : rien n'est relu.
 *
 * Remplace le passage unique de GitHub Actions (live_refresh.yml), que GitHub
 * lançait avec des heures de retard. Le Worker reste gratuit (cron triggers de
 * l'abonnement Workers), la fonction Vercel tient dans l'offre Hobby (une
 * invocation de quelques secondes toutes les 15 min), et Neon ne se réveille
 * que pendant les réunions.
 *
 * Après relecture, la page de chaque course relue, l'accueil, /pronostics et
 * /direct sont marqués à régénérer : le visiteur suivant reçoit encore la page
 * en cache (pas d'attente) et déclenche sa régénération en arrière-plan.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Marge laissée sous `maxDuration` : au-delà, les courses lointaines attendent le passage suivant. */
const TIME_BUDGET_MS = 45_000;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 503, headers: NO_STORE });
  if (!cronAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401, headers: NO_STORE });
  }
  if (!hasDatabase()) return NextResponse.json({ error: "Données indisponibles" }, { status: 503, headers: NO_STORE });

  const started = Date.now();
  const rows = (await getSql().query(
    `select id,
            (extract(epoch from (((race_date + replace(start_time, 'h', ':')::time) at time zone 'Europe/Paris') - now())) / 60)::float8 as minutes_to_start,
            (extract(epoch from (now() - odds_refreshed_at)) / 60)::float8 as refreshed_minutes_ago
       from races
      where race_date = (now() at time zone 'Europe/Paris')::date
        and start_time ~ '^\\d{1,2}[:h]\\d{2}$'
        and ((race_date + replace(start_time, 'h', ':')::time) at time zone 'Europe/Paris') > now() - interval '2 minutes'`,
  )) as Array<{ id: string; minutes_to_start: number; refreshed_minutes_ago: number | null }>;

  const plan = planCronRefresh(
    rows.map(
      (r): CronCandidate => ({
        id: r.id,
        minutesToStart: Number(r.minutes_to_start),
        refreshedMinutesAgo: r.refreshed_minutes_ago === null ? null : Number(r.refreshed_minutes_ago),
      }),
    ),
  );

  const refreshed: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  const scratched: Array<{ raceId: string; horses: Array<{ horseId: string; number: number }> }> = [];
  for (const race of plan) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    try {
      const outcome = await refreshRace(race.id, { minutesToStart: race.minutesToStart });
      if (outcome.status !== "refreshed") {
        skipped.push(race.id);
        continue;
      }
      refreshed.push(race.id);
      if (outcome.scratchedHorseIds.length > 0) {
        scratched.push({ raceId: race.id, horses: outcome.scratchedHorseIds.map((horseId, i) => ({ horseId, number: outcome.scratched[i]! })) });
      }
    } catch (cause) {
      failed.push(race.id);
      console.warn("[cron] %s ignorée : %s", race.id, cause instanceof Error ? cause.message : cause);
    }
  }

  let pushSent = 0;
  if (pushConfigured()) {
    try {
      pushSent = (await sendPushAlerts(scratched)).sent;
    } catch (cause) {
      console.warn("[cron] alertes non envoyées : %s", cause instanceof Error ? cause.message : cause);
    }
  }

  if (refreshed.length > 0) {
    for (const id of refreshed) revalidatePath(`/races/${id}`);
    revalidatePath("/");
    revalidatePath("/pronostics");
    revalidatePath("/direct");
  }

  const summary = {
    candidates: rows.length,
    planned: plan.length,
    refreshed: refreshed.length,
    skipped: skipped.length,
    failed: failed.length,
    pending: plan.length - refreshed.length - skipped.length - failed.length,
    pushSent,
    ms: Date.now() - started,
  };
  console.log("[cron] %s", JSON.stringify(summary));
  // Pages à préchauffer par le Worker : leur régénération se fait alors sur
  // son appel, pas sur celui d'un visiteur (rendu complet + réveil de Neon).
  // Seulement les pages relues à l'instant : pas de lecture base inutile.
  const warm = refreshed.length > 0 ? ["/", "/pronostics", ...refreshed.slice(0, 12).map((id) => `/races/${encodeURIComponent(id)}`)] : [];
  return NextResponse.json({ ...summary, warm }, { headers: NO_STORE });
}
