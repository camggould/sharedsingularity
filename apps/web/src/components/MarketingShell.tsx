"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";

export function MarketingShell({
  isSignedIn,
  children,
}: {
  isSignedIn: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/";

  // Landing page renders its own full-bleed dark HeroGrid nav and FooterGlow
  if (pathname === "/") {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--dh-bg)] text-[var(--dh-fg)]">
      <header className="sticky top-0 z-30 border-b border-[var(--dh-edge)]/70 bg-[var(--dh-bg)]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <div className="flex items-center gap-7">
            <Link href="/" className="text-sm font-semibold tracking-tight">
              Shared Singularity
            </Link>
            <nav className="hidden items-center gap-6 text-sm text-[var(--dh-muted)] sm:flex">
              <Link href="/#how-it-works" className="hover:text-[var(--dh-fg)]">
                How it works
              </Link>
            </nav>
          </div>

          <Link
            href={isSignedIn ? "/marketplace" : "/login"}
            className="dh-button"
          >
            {isSignedIn ? "Open App →" : "Sign in"}
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
        {children}
      </main>

      <footer className="mt-16 border-t border-[var(--dh-edge)]/70">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-6 text-xs text-[var(--dh-faint)]">
          <span>Shared Singularity</span>
          <div className="flex items-center gap-5">
            <Link href="/#how-it-works" className="hover:text-[var(--dh-fg)]">
              How it works
            </Link>
            <Link
              href={isSignedIn ? "/marketplace" : "/login"}
              className="hover:text-[var(--dh-fg)]"
            >
              {isSignedIn ? "Open App" : "Sign in"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
