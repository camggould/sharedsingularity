"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";

export interface PublicProjectPreview {
  owner: string;
  repo: string;
  description: string | null;
  primaryLanguage: string | null;
  testCommand: string | null;
  openCount: number;
}

const HUB_NODES = [
  {
    name: "Claude Code",
    label: "Claude Pro / Max",
    mark: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
      </svg>
    ),
  },
  {
    name: "GitHub",
    label: "Opt-in issues",
    mark: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
      </svg>
    ),
  },
  {
    name: "quotapool CLI",
    label: "Local Go harness",
    mark: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="4 17 10 11 4 5" />
        <line x1="12" y1="19" x2="20" y2="19" />
      </svg>
    ),
  },
  {
    name: "Snapshots",
    label: "SHA-pinned & scanned",
    mark: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    name: "Draft PRs",
    label: "Test-verified diffs",
    mark: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="18" cy="18" r="3" />
        <circle cx="6" cy="6" r="3" />
        <path d="M13 6h3a2 2 0 0 1 2 2v7" />
        <line x1="6" y1="9" x2="6" y2="21" />
      </svg>
    ),
  },
  {
    name: "Zero Custody",
    label: "No tokens uploaded",
    mark: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
  },
];

function computeHubWires(map: HTMLElement): string[] {
  const box = (node: HTMLElement) => {
    let x = 0;
    let y = 0;
    let at: HTMLElement | null = node;
    while (at && at !== map) {
      x += at.offsetLeft;
      y += at.offsetTop;
      at = at.offsetParent as HTMLElement | null;
    }
    return { x, y };
  };

  const hub = map.querySelector(".dh-hub-logo") as HTMLElement | null;
  if (!hub) return [];
  const s = hub.offsetWidth;
  const mid = box(hub).x + s / 2;
  const top = box(hub).y + s / 2;
  const n = (v: number) => v.toFixed(1);
  const path = (a: number[], b: number[], c: number[], d: number[]) =>
    `M${n(a[0])} ${n(a[1])}C${n(b[0])} ${n(b[1])} ${n(c[0])} ${n(c[1])} ${n(d[0])} ${n(d[1])}`;

  const tiles = Array.from(map.querySelectorAll(".dh-hub-tile")) as HTMLElement[];
  return tiles.map((tile, i) => {
    const column = i % 3;
    const side = column === 0 ? -1 : 1;
    const x = box(tile).x + s / 2;
    const y = box(tile).y + s * 0.03;

    if (i < 3 && column !== 1) {
      const from = [mid + side * s * 0.48, top - s * 0.22];
      return path(from, [mid + side * s * 1.25, top + s * 0.12], [x - side * s * 0.02, y - s * 0.95], [x - side * s * 0.08, y]);
    }
    if (i < 3) {
      const from = [mid - s * 0.47, top - s * 0.05];
      return path(from, [mid - s * 1.02, top + s * 0.62], [mid - s * 0.86, top + s * 1.22], [x - s * 0.38, y]);
    }
    if (column !== 1) {
      const from = [mid + side * s * 0.46, top + s * 0.4];
      const to = [x - side * s * 0.42, y + s * 0.03];
      const drop = to[1] - from[1];
      return path(from, [from[0] + side * s * 0.1, from[1] + drop * 0.34], [to[0] - side * s * 0.14, to[1] - drop * 0.3], to);
    }
    const from = [mid + s * 0.49, top + s * 0.06];
    const to = [x + s * 0.5, y + s * 0.1];
    return path(from, [mid + s * 1.55, top + s * 1.25], [mid + s * 1.6, to[1] - s * 0.95], to);
  });
}

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function LandingInteractive({
  projects,
  isSignedIn,
  comingSoon = false,
}: {
  projects: PublicProjectPreview[];
  isSignedIn: boolean;
  comingSoon?: boolean;
}) {
  const [stageTab, setStageTab] = useState<"donor" | "maintainer">("donor");
  const hubMapRef = useRef<HTMLDivElement | null>(null);
  const [wires, setWires] = useState<string[]>([]);
  const [hoveredNode, setHoveredNode] = useState(-1);

  useLayoutEffect(() => {
    const el = hubMapRef.current;
    if (!el) return;
    const draw = () => setWires(computeHubWires(el));
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const primaryHref = isSignedIn ? "/marketplace" : "/login";

  return (
    <div className="dh-landing-root">
      {/* 1. Dark Ruled HeroGrid with multi-layer blue horizon glow */}
      <section className="dh-grid">
        <div className="dh-grid-inner">
          <header className="dh-grid-nav">
            <Link href="/" className="dh-grid-brand">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#2563ff] text-xs font-bold text-white shadow-[0_0_14px_rgba(37,99,255,0.75)]">
                S
              </span>
              Shared Singularity
            </Link>
            <nav>
              <a href="#how-it-works">How it works</a>
              {!comingSoon && <a href="#repos">Open Repos</a>}
              <a
                href="https://github.com/camggould/sharedsingularity"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
            </nav>
            {comingSoon ? (
              <a
                href="https://github.com/camggould/sharedsingularity"
                target="_blank"
                rel="noreferrer"
                className="dh-grid-button dh-grid-button--small ml-auto"
              >
                Star on GitHub <Arrow />
              </a>
            ) : isSignedIn ? (
              <Link href="/marketplace" className="dh-grid-button dh-grid-button--small ml-auto">
                Open App <Arrow />
              </Link>
            ) : (
              <>
                <Link href="/login" className="dh-grid-signin">
                  Sign in
                </Link>
                <Link href="/login" className="dh-grid-button dh-grid-button--small">
                  Start donating <Arrow />
                </Link>
              </>
            )}
          </header>

          <div className="dh-grid-hero">
            <div>
              {comingSoon && (
                <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-200">
                  Launching soon
                </div>
              )}
              <h1>Turn idle AI quota into merged open-source PRs.</h1>
              <div className="dh-grid-actions">
                {comingSoon ? (
                  <a
                    href="https://github.com/camggould/sharedsingularity"
                    target="_blank"
                    rel="noreferrer"
                    className="dh-grid-button"
                  >
                    Follow on GitHub <Arrow />
                  </a>
                ) : (
                  <Link href={primaryHref} className="dh-grid-button">
                    {isSignedIn ? "Open workspace" : "Continue with GitHub"} <Arrow />
                  </Link>
                )}
                <a href="#how-it-works" className="dh-grid-ghost">
                  How it works
                </a>
              </div>
            </div>
            <p>
              Maintainers opt in specific GitHub issues with test commands and
              diff caps. Developers run their own local coding agent via{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-sm text-white">
                quotapool
              </code>
              —zero credentials ever touch our servers.
            </p>
          </div>

          {/* Floating frosted product stage */}
          <div className="dh-grid-stage">
            <div className="dh-grid-window">
              <div className="dh-grid-screen">
                <div className="dh-grid-bar">
                  <span className="dh-grid-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <div className="dh-grid-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      data-active={stageTab === "donor"}
                      onClick={() => setStageTab("donor")}
                    >
                      Donor CLI (quotapool)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      data-active={stageTab === "maintainer"}
                      onClick={() => setStageTab("maintainer")}
                    >
                      Maintainer Config
                    </button>
                  </div>
                  <span className="hidden text-xs text-white/40 sm:inline">
                    sharedsingularity.com
                  </span>
                </div>

                {stageTab === "donor" ? (
                  <div className="grid gap-6 p-6 md:grid-cols-12">
                    <pre className="overflow-x-auto font-mono text-xs leading-6 text-slate-200 md:col-span-7">
                      <code>
                        <span className="text-blue-400">$</span> quotapool run --project camggould/sharedsingularity{"\n"}
                        <span className="text-emerald-400">✓</span> Claimed atomic lease{" "}
                        <span className="text-white/50">7f3c9a12 (TTL 2h)</span>{"\n"}
                        <span className="text-emerald-400">✓</span> Local preflight clean{" "}
                        <span className="text-white/50">(0 injection flags)</span>{"\n"}
                        <span className="text-emerald-400">✓</span> Weekly cap headroom{" "}
                        <span className="text-white/50">7/10 tasks left</span>{"\n\n"}
                        <span className="text-white/50">Commit SHA :</span> a1b2c3d4{"\n"}
                        <span className="text-white/50">Test Cmd   :</span> npm run typecheck &amp;&amp; npm test{"\n"}
                        <span className="text-white/50">Diff Cap   :</span> max 6 files / 250 lines{"\n\n"}
                        <span className="text-blue-400">?</span> Launch local claude-code session?{" "}
                        <span className="text-white">y</span>{"\n"}
                        <span className="text-emerald-400">→</span> Draft PR opened:{" "}
                        <span className="text-blue-300 underline">
                          github.com/camggould/sharedsingularity/pull/101
                        </span>
                      </code>
                    </pre>

                    <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-5 md:col-span-5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-white/50">Weekly cap</span>
                          <span className="font-medium text-blue-300 tabular-nums">3 / 10 tasks</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full w-[30%] rounded-full bg-[#2563ff] shadow-[0_0_12px_#2563ff]" />
                        </div>
                      </div>
                      <div className="space-y-2 border-t border-white/10 pt-4 text-xs text-white/70">
                        <div className="flex justify-between">
                          <span className="text-white/45">Credential custody</span>
                          <span className="text-emerald-400">Local only</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-white/45">Snapshot isolation</span>
                          <span className="text-white">HEAD SHA pinned</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-white/45">Default PR mode</span>
                          <span className="text-white">Draft + lease footer</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-6 p-6 md:grid-cols-12">
                    <pre className="overflow-x-auto font-mono text-xs leading-6 text-slate-200 md:col-span-7">
                      <code>
                        <span className="text-white/45"># .github/sharedsingularity.yml</span>{"\n"}
                        <span className="text-blue-300">opt_in_label:</span> agent-ready{"\n"}
                        <span className="text-blue-300">test_command:</span> npm run typecheck &amp;&amp; npm test{"\n"}
                        <span className="text-blue-300">max_files:</span> 6{"\n"}
                        <span className="text-blue-300">max_lines:</span> 250{"\n"}
                        <span className="text-blue-300">pr_mode:</span> draft{"\n"}
                        <span className="text-blue-300">guidelines:</span> |{"\n"}
                        {"  "}Keep diffs strictly scoped to the snapshot.{"\n"}
                        {"  "}Add unit tests and verify CI passes.
                      </code>
                    </pre>
                    <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-5 md:col-span-5">
                      <div className="space-y-2">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-400">
                          Anti-slop protocol
                        </span>
                        <p className="text-sm font-medium text-white">
                          Zero unsolicited AI PRs.
                        </p>
                        <p className="text-xs leading-relaxed text-white/60">
                          Only issues you explicitly label enter the marketplace.
                          Post-approval edits automatically quarantine active leases.
                        </p>
                      </div>
                      <div className="border-t border-white/10 pt-3 text-xs text-white/50">
                        GitHub App permissions: read-only
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How it works + Glowing Circuit AppHub */}
      <section id="how-it-works" className="dh-hub scroll-mt-6 py-20">
        <div className="mx-auto max-w-5xl px-5">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium uppercase tracking-widest text-blue-400">
              How it works
            </p>
            <h2 className="mt-3 text-3xl font-medium tracking-tight text-white sm:text-4xl">
              Every run stays inside your own toolchain.
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="text-xs font-semibold text-blue-400">01</span>
              <h3 className="mt-2 text-sm font-medium text-white">
                Maintainer labels an issue
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-white/60">
                Applying <code>agent-ready</code> freezes the issue body at HEAD
                SHA and strips prompt-injection patterns.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="text-xs font-semibold text-blue-400">02</span>
              <h3 className="mt-2 text-sm font-medium text-white">
                Donor claims a 2h lease
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-white/60">
                <code>quotapool</code> checks local quota headroom, confirms the
                diff cap, and launches your own local agent CLI.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="text-xs font-semibold text-blue-400">03</span>
              <h3 className="mt-2 text-sm font-medium text-white">
                Verified Draft PR opens
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-white/60">
                Tests run against the repo&apos;s command and a clean Draft PR opens
                with lease attribution—zero tokens uploaded.
              </p>
            </div>
          </div>
        </div>

        <div className="dh-hub-map" ref={hubMapRef}>
          <svg className="dh-hub-wires" aria-hidden="true">
            {wires.map((d, i) => [
              <path
                key={`wire-${i}`}
                className="dh-hub-wire"
                pathLength={1}
                d={d}
                data-on={i === hoveredNode ? "" : undefined}
              />,
              <path
                key={`spark-${i}`}
                className="dh-hub-spark"
                pathLength={1}
                d={d}
                style={{ animationDelay: `${0.8 + i * 0.55}s` }}
              />,
            ])}
          </svg>

          <div className="dh-hub-core">
            <span className="dh-hub-logo" aria-hidden="true">
              <svg viewBox="0 0 40 40" width="52%" height="52%" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="20" cy="20" r="7" />
                <path d="M20 4v6M20 30v6M4 20h6M30 20h6" />
              </svg>
            </span>
            <strong>Shared Singularity</strong>
          </div>

          <ul className="dh-hub-apps">
            {HUB_NODES.map((node, i) => (
              <li
                key={node.name}
                onPointerEnter={() => setHoveredNode(i)}
                onPointerLeave={() => setHoveredNode(-1)}
              >
                <span className="dh-hub-tile" role="img" aria-label={node.name}>
                  {node.mark}
                </span>
                <p>{node.label}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 3. Live Opt-In Repositories */}
      {projects.length > 0 && (
        <section
          id="repos"
          className="border-t border-white/10 bg-[#050507] py-20"
        >
          <div className="mx-auto max-w-5xl space-y-8 px-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-widest text-blue-400">
                  Live opt-in backlog
                </p>
                <h2 className="mt-2 text-2xl font-medium tracking-tight text-white sm:text-3xl">
                  Repositories ready for agents
                </h2>
              </div>
              <Link
                href={primaryHref}
                className="text-xs font-medium text-blue-300 hover:text-white"
              >
                {isSignedIn ? "Open Marketplace →" : "Sign in to claim →"}
              </Link>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {projects.map((p) => (
                <Link
                  key={`${p.owner}/${p.repo}`}
                  href={isSignedIn ? `/projects/${p.owner}/${p.repo}` : `/login?next=${encodeURIComponent(`/projects/${p.owner}/${p.repo}`)}`}
                  className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-blue-500/50 hover:bg-white/[0.06]"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-white group-hover:text-blue-300">
                        {p.owner}/{p.repo}
                      </span>
                      {p.primaryLanguage && (
                        <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-white/70">
                          {p.primaryLanguage}
                        </span>
                      )}
                    </div>
                    {p.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-white/60">
                        {p.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 text-xs">
                    <span className="font-medium text-blue-300">{p.openCount} open</span>
                    <span className="truncate text-white/45">
                      {p.testCommand ? (
                        <code className="font-mono text-[11px]">{p.testCommand}</code>
                      ) : (
                        "agent-ready"
                      )}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Dark FooterGlow */}
      <footer className="dh-footer">
        <div className="dh-footer-panel">
          <div className="dh-footer-pitch">
            <h2>
              {comingSoon
                ? "Launching soon. Follow development on GitHub."
                : "Stop letting weekly AI quota expire unused."}
            </h2>
            <div className="flex flex-wrap gap-3">
              {comingSoon ? (
                <a
                  href="https://github.com/camggould/sharedsingularity"
                  target="_blank"
                  rel="noreferrer"
                  className="dh-footer-cta-btn"
                >
                  Star on GitHub
                  <Arrow />
                </a>
              ) : (
                <Link href={primaryHref} className="dh-footer-cta-btn">
                  {isSignedIn ? "Open App" : "Sign in with GitHub"}
                  <Arrow />
                </Link>
              )}
              <a href="#how-it-works" className="dh-footer-ghost-btn">
                How it works
              </a>
            </div>
          </div>

          <div className="dh-footer-base">
            <small>© 2026 Shared Singularity — MIT (CLI/Shared) · AGPL-3.0 (Web)</small>
            <nav aria-label="Footer">
              <a href="#how-it-works">How it works</a>
              {!comingSoon && <a href="#repos">Open Repos</a>}
              {!comingSoon && (
                <Link href={primaryHref}>{isSignedIn ? "Workspace" : "Sign in"}</Link>
              )}
              <a
                href="https://github.com/camggould/sharedsingularity"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
