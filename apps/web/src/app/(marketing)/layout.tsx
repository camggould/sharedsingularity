import { cookies } from "next/headers";
import { MarketingShell } from "@/components/MarketingShell";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export default async function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const isSignedIn = Boolean(raw && verifySessionToken(raw));

  return <MarketingShell isSignedIn={isSignedIn}>{children}</MarketingShell>;
}
