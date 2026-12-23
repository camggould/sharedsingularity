"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, type ReactNode } from "react";

const WAVE =
  "M-200 -60H1480V250C1380 215 1150 200 1040 250C960 290 940 330 860 350C700 395 560 400 420 360C280 320 120 300 -200 340Z";
const FOAM =
  "M-200 -60H1480V282C1380 247 1150 232 1040 282C960 322 940 362 860 382C700 427 560 432 420 392C280 352 120 332 -200 372Z";
const SOLID =
  "M-200 -60H1480V140C1380 105 1150 90 1040 140C960 180 940 220 860 240C700 285 560 290 420 250C280 210 120 190 -200 230Z";

export function DitherWave({ children }: { children: ReactNode }) {
  return (
    <section className="dh-wave">
      <svg
        className="dh-wave-art"
        viewBox="0 0 1280 620"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="dhw-sea"
            x1="0"
            y1="0"
            x2="0"
            y2="600"
            gradientUnits="userSpaceOnUse"
          >
            <stop className="dh-wave-deep" offset="0" />
            <stop className="dh-wave-mid" offset=".55" />
            <stop className="dh-wave-pale" offset="1" />
          </linearGradient>
          <pattern
            id="dhw-dots"
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
          >
            <rect width="3.6" height="3.6" fill="#fff" />
          </pattern>
          <filter
            id="dhw-dither"
            x="-10%"
            y="-20%"
            width="120%"
            height="160%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceAlpha" stdDeviation="30" result="blur" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.21"
              numOctaves="1"
              seed="11"
              result="noise"
            />
            <feColorMatrix
              in="noise"
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.7 0 0 0 -0.35"
              result="grain"
            />
            <feComposite
              in="blur"
              in2="grain"
              operator="arithmetic"
              k1="0"
              k2="1"
              k3="1"
              k4="-1"
              result="sum"
            />
            <feComponentTransfer in="sum">
              <feFuncA type="linear" slope="60" intercept="0" />
            </feComponentTransfer>
          </filter>
          <filter id="dhw-soft" x="-10%" y="-20%" width="120%" height="160%">
            <feGaussianBlur stdDeviation="22" />
          </filter>
          <mask
            id="dhw-grid"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1280"
            height="520"
          >
            <rect width="1280" height="520" fill="url(#dhw-dots)" />
          </mask>
          <mask
            id="dhw-sea-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1280"
            height="520"
            style={{ maskType: "alpha" }}
          >
            <g mask="url(#dhw-grid)">
              <path filter="url(#dhw-dither)" fill="#fff" d={WAVE} />
            </g>
          </mask>
          <mask
            id="dhw-foam-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1280"
            height="520"
            style={{ maskType: "alpha" }}
          >
            <g mask="url(#dhw-grid)">
              <path filter="url(#dhw-dither)" fill="#fff" d={FOAM} />
            </g>
          </mask>
        </defs>
        <rect className="dh-wave-top" width="1280" height="200" />
        <g transform="translate(0 100)">
          <rect
            className="dh-wave-foam dh-wave-tide dh-wave-tide--slow"
            width="1280"
            height="520"
            mask="url(#dhw-foam-mask)"
          />
          <rect
            className="dh-wave-tide"
            width="1280"
            height="520"
            fill="url(#dhw-sea)"
            mask="url(#dhw-sea-mask)"
          />
          <path
            className="dh-wave-tide"
            filter="url(#dhw-soft)"
            fill="url(#dhw-sea)"
            d={SOLID}
          />
        </g>
      </svg>
      <div className="dh-wave-content">{children}</div>
    </section>
  );
}

export function DitherButton({
  children,
  href,
  quiet = false,
  arrow = true,
  onClick,
  type = "button",
}: {
  children: ReactNode;
  href?: string;
  quiet?: boolean;
  arrow?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  const content = (
    <>
      {children}
      {arrow && (
        <svg
          viewBox="0 0 16 16"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 8h9.5M8.5 4l4 4-4 4" />
        </svg>
      )}
    </>
  );

  if (href) {
    if (href.startsWith("/api/")) {
      return (
        <a
          href={href}
          className="dh-dbutton"
          data-quiet={quiet ? "" : undefined}
        >
          {content}
        </a>
      );
    }
    return (
      <Link
        href={href}
        className="dh-dbutton"
        data-quiet={quiet ? "" : undefined}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      className="dh-dbutton"
      data-quiet={quiet ? "" : undefined}
    >
      {content}
    </button>
  );
}

export interface SideNavGroup {
  title: string;
  items: Array<{ href: string; label: string; tag?: string }>;
}

export function SideNav({
  groups,
  current,
  label = "Workspace navigation",
}: {
  groups: SideNavGroup[];
  current: string;
  label?: string;
}) {
  const nav = useRef<HTMLElement | null>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const element = nav.current;
    if (!element) return;
    const place = (animate: boolean) => {
      const chosen = element.querySelector("a[aria-current]") as HTMLElement | null;
      if (!chosen) {
        element.removeAttribute("data-ready");
        return;
      }
      element.toggleAttribute("data-still", !animate);
      element.style.setProperty("--dh-sidenav-top", `${chosen.offsetTop}px`);
      element.setAttribute("data-ready", "");
    };
    place(!first.current);
    first.current = false;
    const watcher = new ResizeObserver(() => place(false));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [current]);

  return (
    <nav className="dh-sidenav" aria-label={label} ref={nav}>
      {groups.map((group) => (
        <div key={group.title} style={{ display: "contents" }}>
          <p>{group.title}</p>
          {group.items.map((item) => {
            const active =
              current === item.href ||
              (item.href === "/marketplace" && current.startsWith("/projects/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
                {item.tag && <b>{item.tag}</b>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const group = useRef<HTMLDivElement | null>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const element = group.current;
    if (!element) return;
    const place = (animate: boolean) => {
      const picked = element.querySelector(
        '[aria-checked="true"]'
      ) as HTMLElement | null;
      if (!picked) return;
      element.toggleAttribute("data-still", !animate);
      element.style.setProperty("--dh-seg-left", `${picked.offsetLeft}px`);
      element.style.setProperty("--dh-seg-width", `${picked.offsetWidth}px`);
      element.setAttribute("data-ready", "");
    };
    place(!first.current);
    first.current = false;
    const watcher = new ResizeObserver(() => place(false));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [value]);

  return (
    <div className="dh-seg" role="radiogroup" aria-label={label} ref={group}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}) {
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="dh-progress">
      <div className="dh-progress-head">
        <span>{label}</span>
        <span>{detail ?? `${percent}%`}</span>
      </div>
      <div className="dh-progress-track">
        <i style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function Notice({
  kind = "info",
  title,
  children,
}: {
  kind?: "info" | "good" | "warn" | "bad";
  title?: string;
  children: ReactNode;
}) {
  return (
    <p
      className="dh-notice"
      data-kind={kind === "info" ? undefined : kind}
      role={kind === "bad" ? "alert" : "status"}
    >
      <span>
        {title && <b>{title} </b>}
        {children}
      </span>
    </p>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "blue" | "amber";
}) {
  const toneClass =
    tone === "green"
      ? "dh-badge dh-badge--green"
      : tone === "blue"
        ? "dh-badge dh-badge--blue"
        : tone === "amber"
          ? "dh-badge dh-badge--amber"
          : "dh-badge";
  return <span className={toneClass}>{children}</span>;
}

export function CtaBanner({
  title,
  text,
  action,
  href,
  other,
  otherHref,
}: {
  title: string;
  text: string;
  action: string;
  href: string;
  other?: string;
  otherHref?: string;
}) {
  return (
    <section className="dh-cta">
      <div className="dh-cta-panel">
        <div className="dh-cta-fill" aria-hidden="true" />
        <div className="dh-cta-text">
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        <div className="dh-cta-actions">
          <a className="dh-cta-main" href={href}>
            {action}
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 8h9M8.5 4l4 4-4 4" />
            </svg>
          </a>
          {other && otherHref && (
            <Link className="dh-cta-other" href={otherHref}>
              {other}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
