"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Notice } from "@/components/dh";

function CliAuthorizeInner() {
  const searchParams = useSearchParams();
  const [userCode, setUserCode] = useState(searchParams.get("code") ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleApprove(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch("/api/cli/device-code/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userCode }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Failed to approve code.");
      else {
        setStatus(`Approved ${data.userCode} for @${data.approvedFor}. Return to your terminal.`);
      }
    } catch {
      setError("Network error while approving device code.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="dh-card mx-auto max-w-sm space-y-5 p-7">
      <div className="space-y-1">
        <h1 className="text-lg font-medium text-[var(--dh-fg)]">Pair quotapool</h1>
        <p className="text-xs text-[var(--dh-muted)]">
          Enter the code printed by <code>quotapool login</code>.
        </p>
      </div>

      <form onSubmit={handleApprove} className="space-y-4">
        <label className="dh-field">
          <span>Device code</span>
          <input
            type="text"
            required
            placeholder="ABCD-1234"
            value={userCode}
            onChange={(e) => setUserCode(e.target.value.toUpperCase())}
            className="dh-input text-base uppercase tracking-widest"
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="dh-button w-full"
        >
          {submitting ? "Approving..." : "Approve"}
        </button>
      </form>

      {status && <Notice kind="good">{status}</Notice>}
      {error && <Notice kind="bad">{error}</Notice>}
    </div>
  );
}

export default function CliAuthorizePage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-sm text-[var(--dh-faint)]">Loading...</p>}>
      <CliAuthorizeInner />
    </Suspense>
  );
}
