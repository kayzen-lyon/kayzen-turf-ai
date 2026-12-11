import type { Metadata } from "next";
import { HomePage, type DashboardPerformance } from "@/components/home/home-page";
import { getLatestTrackRecord, getRaces } from "@/lib/race-repository";
import type { RaceAnalysis } from "@/lib/types";

// `force-dynamic` refaisait la cascade de requêtes à chaque visite (TTFB mesuré
// à 2,2 s). Cinq minutes de fraîcheur réduisent les lectures répétées sans
// retarder les données live, qui sont actualisées séparément.
export const revalidate = 3600;

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const [races, report] = await Promise.all([getRaces(), getLatestTrackRecord()]);
  const rank1 = report?.signals.find((s) => s.key === "rank1-sg");
  const performance: DashboardPerformance | null = report
    ? {
        generatedAt: report.generatedAt,
        racesEvaluated: Number(report.racesEvaluated ?? 0),
        top3HitsPerRace: Number((report.accuracy as { top3HitsPerRace?: number } | undefined)?.top3HitsPerRace ?? 0),
        rank1WinRate: rank1?.hitRate ?? null,
        rank1Roi: rank1?.roi ?? null,
        rank1Bets: rank1?.bets ?? 0,
      }
    : null;

  return <HomePage performance={performance} races={races.map(forHome)} />;
}

/**
 * `HomePage` est un composant client : tout ce qu'il reçoit est sérialisé dans
 * le HTML. Les historiques de chaque cheval (`history`), le contexte du modèle
 * (`raceContext`) et les facteurs texte ne servent qu'au calcul serveur ou à la
 * page course ; sur trois jours de programme, ils alourdissaient l'accueil
 * sans jamais être lus par ses composants.
 */
function forHome(race: RaceAnalysis): RaceAnalysis {
  return {
    ...race,
    horses: race.horses.map((horse) => {
      const { history, raceContext, ...rest } = horse;
      void history;
      void raceContext;
      return { ...rest, factors: [] };
    }),
  };
}
