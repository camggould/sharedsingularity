/**
 * Temporary Coming Soon launch gate.
 * Defaults to true until NEXT_PUBLIC_COMING_SOON="false" is set (or this default is flipped).
 */
export function isComingSoonMode(): boolean {
  return process.env.NEXT_PUBLIC_COMING_SOON !== "false";
}
