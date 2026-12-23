"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { SideNav, type SideNavGroup } from "@/components/dh";

export interface WorkspaceUser {
  id: string;
  githubLogin: string;
}

const SIDEBAR_GROUPS: SideNavGroup[] = [
  {
    title: "CONTRIBUTE",
    items: [
      { href: "/marketplace", label: "Marketplace" },
      { href: "/dashboard/donor", label: "Quota & Leases" },
    ],
  },
  {
    title: "MAINTAIN",
    items: [{ href: "/dashboard/maintainer", label: "Repositories" }],
  },
  {
    title: "TOOLS",
    items: [
      { href: "/cli/authorize", label: "Pair CLI" },
      { href: "/guide", label: "Guide" },
    ],
  },
];

export function WorkspaceShell({
  user,
  children,
}: {
  user: WorkspaceUser;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/marketplace";

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }

  return (
    <div className="min-h-screen bg-[var(--dh-bg)] text-[var(--dh-fg)]">
      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--dh-edge)] bg-[var(--dh-raised)] px-4 py-3 md:hidden">
        <Link href="/marketplace" className="text-sm font-semibold tracking-tight">
          Shared Singularity
        </Link>
        <div className="flex items-center gap-3 text-xs">
          <Link href="/marketplace" className="text-[var(--dh-muted)]">
            Issues
          </Link>
          <Link href="/dashboard/donor" className="text-[var(--dh-muted)]">
            Quota
          </Link>
          <Link href="/dashboard/maintainer" className="text-[var(--dh-muted)]">
            Repos
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="text-[var(--dh-faint)]"
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="mx-auto flex min-h-screen max-w-[1220px]">
        <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col justify-between border-r border-[var(--dh-edge)]/70 bg-[var(--dh-bg)] px-4 py-6 md:flex">
          <div className="space-y-7">
            <Link
              href="/marketplace"
              className="block px-3 text-sm font-semibold tracking-tight text-[var(--dh-fg)]"
            >
              Shared Singularity
            </Link>

            <SideNav groups={SIDEBAR_GROUPS} current={pathname} />
          </div>

          <div className="flex items-center justify-between border-t border-[var(--dh-edge)]/70 px-3 pt-4 text-xs">
            <span className="truncate font-medium text-[var(--dh-fg)]">
              @{user.githubLogin}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 text-[var(--dh-muted)] hover:text-[var(--dh-fg)]"
            >
              Sign out
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-5 py-8 sm:px-10 sm:py-10">
          <div className="mx-auto max-w-4xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
