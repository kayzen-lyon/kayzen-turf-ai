import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { DayParam } from "@/lib/pronostics-filters";
import { PronosticsView, pronosticsMetadata } from "../pronostics-view";

export const revalidate = 3600;
/** Seuls « hier » et « demain » existent : aujourd'hui vit sur /pronostics. */
export const dynamicParams = false;

const JOURS = ["hier", "demain"] as const satisfies readonly DayParam[];
type Jour = (typeof JOURS)[number];

type PageProps = { params: Promise<{ jour: string }> };

export function generateStaticParams() {
  return JOURS.map((jour) => ({ jour }));
}

function lireJour(jour: string): Jour | null {
  return (JOURS as readonly string[]).includes(jour) ? (jour as Jour) : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const jour = lireJour((await params).jour);
  return jour ? pronosticsMetadata(jour) : {};
}

export default async function PronosticsJourPage({ params }: PageProps) {
  const jour = lireJour((await params).jour);
  if (!jour) notFound();
  return <PronosticsView param={jour} />;
}
