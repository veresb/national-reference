/** Display formatting only: rounding for display, never arithmetic on the statistics. */

const MINUS = "−";

/** Two decimals, no sign on positives; true minus sign on negatives. */
export function fixed2(n: number): string {
  const s = Math.abs(n).toFixed(2);
  return n < 0 && s !== "0.00" ? MINUS + s : s;
}

/** Two decimals with the sign always shown: "+1.23", "−0.74", "0.00". */
export function signed(n: number): string {
  const s = Math.abs(n).toFixed(2);
  if (s === "0.00") return "0.00";
  return (n > 0 ? "+" : MINUS) + s;
}

/** "pos" | "neg" | "zero", by the value as displayed. */
export function sign(n: number): "pos" | "neg" | "zero" {
  const s = Math.abs(n).toFixed(2);
  return s === "0.00" ? "zero" : n > 0 ? "pos" : "neg";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-05-13" -> "13 May 2026" */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}

export const SOURCE_NAMES: Record<string, string> = { worldbank: "World Bank", ameco: "AMECO", ksh: "KSH" };
export const COUNTRY_SHORT: Record<string, string> = { HUN: "HU", CZE: "CZ", POL: "PL", SVK: "SK" };
export const COUNTRY_NAMES: Record<string, string> = { HUN: "Hungary", CZE: "Czechia", POL: "Poland", SVK: "Slovakia" };

export const MARK = { unqualified: "‡", reconstructed: "†", notes: "§" } as const;

const NOTE_LABELS: Record<string, string> = {
  break_in_series: "break in series",
  estimated: "estimated",
  preliminary: "preliminary",
  other: "other note",
};

/** [{country: "POL", codes: ["estimated", "preliminary"]}] -> "PL GDP per capita: estimated, preliminary" */
export function notesText(notes: { country: string; codes: string[] }[], label: string): string {
  return notes
    .map((n) => `${COUNTRY_SHORT[n.country] ?? n.country} ${label}: ${n.codes.map((c) => NOTE_LABELS[c] ?? c).join(", ")}`)
    .join("; ");
}
