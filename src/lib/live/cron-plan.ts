/**
 * PLAN D'UN PASSAGE PLANIFIÉ — quelles courses relire au PMU, dans quel ordre.
 *
 * Depuis le 22/12/2026, le rafraîchissement des cotes est déclenché de
 * l'extérieur (Worker Cloudflare planifié, voir workers/turf-cron) qui appelle
 * `/api/cron/refresh` toutes les 15 minutes pendant les réunions. GitHub
 * Actions déclenchait le passage unique quotidien avec jusqu'à neuf heures de
 * retard (12:35 prévu, 21:15 réel le 21/12/2026) : toutes les courses restaient
 * « Cotes à venir ».
 *
 * Règles :
 *   - toute course qui part dans les `aheadMinutes` (ou partie depuis moins de
 *     2 min) est relue ; le verrou de `refreshRace` borne déjà la cadence ;
 *   - une course plus lointaine n'est relue que si elle n'a jamais été relue, ou
 *     pas depuis `staleMinutes` : c'est ce qui donne la cote du matin à tout le
 *     programme dès le premier passage de la journée ;
 *   - les plus proches du départ d'abord : si le temps manque, ce sont les
 *     lointaines qui attendent le passage suivant.
 *
 * Fonction pure : l'horloge et la base restent à l'appelant.
 */

export type CronCandidate = {
  id: string;
  /** Minutes avant le départ (négatif : déjà parti). */
  minutesToStart: number;
  /** Minutes depuis la dernière relecture du PMU, `null` si jamais relue. */
  refreshedMinutesAgo: number | null;
};

export const CRON_AHEAD_MINUTES = 120;
export const CRON_STALE_MINUTES = 180;
export const CRON_PAST_MINUTES = 2;
export const CRON_MAX_RACES = 60;

export function planCronRefresh(
  candidates: CronCandidate[],
  { aheadMinutes = CRON_AHEAD_MINUTES, staleMinutes = CRON_STALE_MINUTES, maxRaces = CRON_MAX_RACES } = {},
): CronCandidate[] {
  return candidates
    .filter((c) => Number.isFinite(c.minutesToStart) && c.minutesToStart >= -CRON_PAST_MINUTES)
    .filter(
      (c) =>
        c.minutesToStart <= aheadMinutes ||
        c.refreshedMinutesAgo === null ||
        !Number.isFinite(c.refreshedMinutesAgo) ||
        c.refreshedMinutesAgo >= staleMinutes,
    )
    .sort((a, b) => a.minutesToStart - b.minutesToStart)
    .slice(0, maxRaces);
}

/**
 * Comparaison du jeton reçu au secret attendu, en temps constant sur la
 * longueur du secret. Secret absent ou trop court : toujours refusé.
 */
export function cronAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
