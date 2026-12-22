/**
 * kayzen-turf-cron — Worker Cloudflare planifié de PronoTurf (Kayzen Turf AI).
 *
 * Toutes les 15 minutes pendant les réunions (voir wrangler.toml), il appelle
 * la route protégée du site qui relit les cotes PMU :
 *   GET https://kayzen-turf-ai.vercel.app/api/cron/refresh
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Le même secret doit être posé à deux endroits (jamais dans le code) :
 *   - Vercel, projet kayzen-turf-ai, variable d'environnement CRON_SECRET (Production) ;
 *   - ce Worker : `npx wrangler secret put CRON_SECRET`.
 *
 * Coût : 0 €. Les cron triggers sont inclus dans l'offre Workers ; une
 * invocation toutes les 15 min reste très loin des quotas.
 */
const DEFAULT_TARGET = "https://kayzen-turf-ai.vercel.app/api/cron/refresh";

async function run(env) {
  if (!env.CRON_SECRET) {
    console.warn("[turf-cron] CRON_SECRET absent : rien n'est appelé");
    return { status: 0, body: "CRON_SECRET absent" };
  }
  const response = await fetch(env.TARGET_URL || DEFAULT_TARGET, {
    headers: { authorization: `Bearer ${env.CRON_SECRET}`, "user-agent": "kayzen-turf-cron" },
  });
  const text = await response.text();
  console.log(`[turf-cron] HTTP ${response.status} ${text.slice(0, 500)}`);
  // Préchauffage : la route renvoie les pages qu'elle vient de marquer à
  // régénérer. Les demander ici fait régénérer le cache par le Worker plutôt
  // qu'à l'arrivée d'un visiteur. Chemins relatifs du site seulement.
  if (response.ok) {
    let warm = [];
    try {
      warm = JSON.parse(text).warm ?? [];
    } catch {
      warm = [];
    }
    const origin = new URL(env.TARGET_URL || DEFAULT_TARGET).origin;
    for (const path of warm.slice(0, 14)) {
      if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) continue;
      try {
        // Sert la page en cache et lance sa régénération en arrière-plan.
        await fetch(origin + path, { headers: { "user-agent": "kayzen-turf-cron" } });
      } catch (error) {
        console.warn(`[turf-cron] préchauffage ${path} : ${error}`);
      }
    }
  }
  return { status: response.status };
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(run(env));
  },
  // Aucune page publique : le Worker ne répond qu'au planificateur.
  async fetch() {
    return new Response("Not found", { status: 404 });
  },
};
