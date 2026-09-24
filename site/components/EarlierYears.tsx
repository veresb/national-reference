"use client";

import { useState, type ReactNode } from "react";

/**
 * Hides table rows marked `data-early` until the reader asks for them. Every row is in
 * the static HTML; this only toggles a class, so it works in the static export.
 */
export function EarlierYears({ from, to, children }: { from: number; to: number; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={shown ? undefined : "hide-early"}>
      <button
        type="button"
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
        className="mb-2 rounded border border-[var(--rule)] px-2 py-0.5 text-xs text-[var(--accent)] hover:underline"
      >
        {shown ? `Hide ${from}–${to}` : `Show earlier years (${from}–${to})`}
      </button>
      {children}
    </div>
  );
}
