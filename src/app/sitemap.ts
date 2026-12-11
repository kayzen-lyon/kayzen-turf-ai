import type { MetadataRoute } from "next";

import { CHANGELOG } from "@/lib/changelog";
import { getRaces } from "@/lib/race-repository";
import { SITE_URL } from "@/lib/site";

/**
 * Le sitemap déclarait `https://kayzen-pronostic.fr`, domaine qui ne résout pas
 * en DNS : les 12 URLs servies étaient inexploitables. Il ne listait par
 * ailleurs que les pages statiques, en omettant les pages de courses — le cœur
 * du contenu, plusieurs dizaines d'URLs par jour.
 */
/**
 * Le sitemap rejouait la cascade de requêtes base à chaque passage de robot —
 * et un sitemap est appelé souvent. Une heure de fraîcheur suffit : le
 * programme ne bouge qu'à l'import matinal.
 */
export const revalidate = 3600;

/**
 * Les pages statiques annonçaient `lastModified: now` à chaque génération :
 * un robot qui voit une page « modifiée » toutes les heures finit par ne plus
 * croire la date, y compris pour les pages de courses où elle est vraie. Date
 * fixe, à mettre à jour lorsque le contenu de ces pages change réellement.
 */
const DERNIERE_MODIFICATION_STATIQUE = "2026-10-02";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE_URL;
  const now = new Date().toISOString();
  const fixe = DERNIERE_MODIFICATION_STATIQUE;

  const statiques: MetadataRoute.Sitemap = [
    { url: base,                            lastModified: now,  changeFrequency: "daily",   priority: 1.0 },
    { url: `${base}/pronostics`,            lastModified: now,  changeFrequency: "daily",   priority: 0.9 },
    { url: `${base}/pronostics/demain`,     lastModified: now,  changeFrequency: "daily",   priority: 0.7 },
    { url: `${base}/direct`,                lastModified: now,  changeFrequency: "hourly",  priority: 0.7 },
    { url: `${base}/tarifs`,                lastModified: fixe, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/methode`,               lastModified: fixe, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/track-record`,          lastModified: now,  changeFrequency: "daily",   priority: 0.8 },
    { url: `${base}/lexique`,               lastModified: fixe, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/nouveautes`,            lastModified: CHANGELOG[0]?.date ?? fixe, changeFrequency: "weekly", priority: 0.5 },
    { url: `${base}/etat`,                                      changeFrequency: "hourly",  priority: 0.3 },
    { url: `${base}/jeu-responsable`,       lastModified: fixe, changeFrequency: "yearly",  priority: 0.4 },
    { url: `${base}/mentions-legales`,      lastModified: fixe, changeFrequency: "yearly",  priority: 0.3 },
    { url: `${base}/cgu`,                   lastModified: fixe, changeFrequency: "yearly",  priority: 0.3 },
    { url: `${base}/cgv`,                   lastModified: fixe, changeFrequency: "yearly",  priority: 0.3 },
    { url: `${base}/confidentialite`,       lastModified: fixe, changeFrequency: "yearly",  priority: 0.3 },
    { url: `${base}/cookies`,               lastModified: fixe, changeFrequency: "yearly",  priority: 0.3 },
    { url: `${base}/accessibilite`,         lastModified: fixe, changeFrequency: "yearly",  priority: 0.2 },
  ];

  let courses: MetadataRoute.Sitemap = [];
  try {
    // Hier figurait dans le sitemap : des dizaines d'URLs de courses déjà
    // courues, que le site lui-même n'affiche plus en avant. Seules les
    // courses à venir — aujourd'hui et demain — méritent d'être poussées.
    const [aujourdhui, demain] = await Promise.all([
      getRaces({ day: "today" }),
      getRaces({ day: "tomorrow" }),
    ]);
    // La page « forme » de chaque course a son propre canonical : elle doit
    // aussi être déclarée, sinon elle n'est découverte que par les liens.
    courses = [...aujourdhui, ...demain].flatMap((race) => {
      const chemin = `${base}/races/${encodeURIComponent(race.id)}`;
      return [
        { url: chemin, lastModified: now, changeFrequency: "hourly" as const, priority: 0.8 },
        { url: `${chemin}/forme`, lastModified: now, changeFrequency: "daily" as const, priority: 0.5 },
      ];
    });
  } catch {
    // Une panne base doit dégrader le sitemap, pas casser le build.
  }

  return [...statiques, ...courses];
}
