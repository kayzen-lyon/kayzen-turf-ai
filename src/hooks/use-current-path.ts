import { usePathname } from "next/navigation";

/**
 * Chemin de la page, avec l'accueil toujours rendu « / ».
 *
 * Quand Vercel régénère l'accueil (ISR), `usePathname()` y vaut « /index » côté
 * serveur et « / » dans le navigateur : le lien actif différait, et React
 * rejetait le HTML servi (erreur d'hydratation 418).
 */
export function useCurrentPath(): string {
  const pathname = usePathname();
  return pathname === "/index" ? "/" : pathname;
}
