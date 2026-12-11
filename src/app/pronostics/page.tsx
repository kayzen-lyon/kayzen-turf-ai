import type { Metadata } from "next";
import { PronosticsView, pronosticsMetadata } from "./pronostics-view";

// Le calcul des pronostics est mis en cache 5 min par jour dans
// `loadPronostics` ; la page est régénérée au plus une fois par heure.
export const revalidate = 3600;

export const metadata: Metadata = pronosticsMetadata("aujourdhui");

export default function PronosticsPage() {
  return <PronosticsView param="aujourdhui" />;
}
