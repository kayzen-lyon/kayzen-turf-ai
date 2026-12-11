import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

/**
 * Connexion du site : `DATABASE_URL_APP` en priorité, sinon `DATABASE_URL`.
 *
 * `DATABASE_URL` est posée par l'intégration Neon × Vercel avec le rôle
 * propriétaire (tous les droits, `drop table` compris). Le site utilise un rôle
 * restreint, `app_web` : lecture partout, écriture seulement sur les tables
 * qu'il remplit lui-même (demandes RGPD, abonnements push, relance des cotes).
 * Son adresse est déclarée à part, dans `DATABASE_URL_APP`, pour ne pas toucher
 * la variable gérée par l'intégration. Les scripts d'import et de schéma
 * (GitHub Actions) gardent le rôle propriétaire via leur `DATABASE_URL`.
 */
let sqlClient: NeonQueryFunction<false, false> | null = null;

function connectionString(): string | undefined {
  return process.env.DATABASE_URL_APP || process.env.DATABASE_URL;
}

export function hasDatabase() {
  return Boolean(connectionString());
}

export function getSql() {
  const url = connectionString();
  if (!url) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!sqlClient) {
    sqlClient = neon(url);
  }

  return sqlClient;
}
