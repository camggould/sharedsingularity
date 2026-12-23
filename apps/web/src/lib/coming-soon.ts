/**
 * Launch gate for Coming Soon mode.
 * - Explicit NEXT_PUBLIC_COMING_SOON="true" / "false" always wins.
 * - Otherwise defaults to Coming Soon on Vercel Production only,
 *   and automatically unlocks the full app on Vercel Preview and local dev.
 */
export function isComingSoonMode(): boolean {
  if (process.env.NEXT_PUBLIC_COMING_SOON === "false") return false;
  if (process.env.NEXT_PUBLIC_COMING_SOON === "true") return true;
  return process.env.VERCEL_ENV === "production";
}
