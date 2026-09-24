import type { ReactNode } from "react";

/**
 * A column header with a one-sentence definition, shown on hover or keyboard focus.
 * The tooltip opens below the header, inside the table, so a scrolling table does not clip it.
 */
export function Th({
  id,
  tip,
  children,
  className = "",
  align = "left",
}: {
  id: string;
  tip: string;
  children: ReactNode;
  className?: string;
  /** Which edge the tooltip is anchored to; use "right" for columns near the table's right edge. */
  align?: "left" | "right";
}) {
  return (
    <th scope="col" className={className}>
      <span
        tabIndex={0}
        aria-describedby={`tip-${id}`}
        className="group relative cursor-help border-b border-dotted border-[var(--muted)] outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
      >
        {children}
        <span
          role="tooltip"
          id={`tip-${id}`}
          className={`pointer-events-none invisible absolute top-full z-20 mt-1.5 w-64 whitespace-normal rounded border border-[var(--rule)] bg-[var(--bg)] px-2 py-1.5 text-left text-xs font-normal leading-snug text-[var(--fg)] shadow-md group-hover:visible group-focus:visible ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {tip}
        </span>
      </span>
    </th>
  );
}
