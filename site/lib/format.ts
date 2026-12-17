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

/** A whole number with thousands separators: 31485.57 -> "31,486". */
export function whole(n: number): string {
  return n.toLocaleString("en-GB", { maximumFractionDigits: 0 }).replace("-", MINUS);
}

/** People -> millions, two decimals: 9_775_564 -> "9.78". */
export function millions2(n: number): string {
  return (n / 1e6).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** International $ -> billions, one decimal, thousands separators: 3.1e11 -> "310.4". */
export function billions1(n: number): string {
  return (n / 1e9).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** One decimal with the sign always shown: "+4.4", "−0.1", "0.0". */
export function signed1(n: number): string {
  const s = Math.abs(n).toFixed(1);
  if (s === "0.0") return "0.0";
  return (n > 0 ? "+" : MINUS) + s;
}

/**
 * A "previous year = 100" index shown as a percentage change, as KSH publishes it:
 * 104.4 -> "+4.4", 99.9 -> "−0.1". A display transform only.
 */
export function yoyChange(index: number): string {
  return signed1(index - 100);
}

/** One decimal, no sign: life expectancy in years. */
export function fixed1(n: number): string {
  const s = Math.abs(n).toFixed(1);
  return n < 0 && s !== "0.0" ? MINUS + s : s;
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

export const SOURCE_NAMES: Record<string, string> = { worldbank: "World Bank", ameco: "AMECO", ksh: "KSH", eurostat: "Eurostat" };
export const COUNTRY_SHORT: Record<string, string> = { HUN: "HU", CZE: "CZ", POL: "PL", SVK: "SK" };
export const COUNTRY_NAMES: Record<string, string> = { HUN: "Hungary", CZE: "Czechia", POL: "Poland", SVK: "Slovakia" };

export const INDICATOR_LABELS: Record<string, string> = {
  population: "population",
  gdp_ppp: "GDP",
  gdp_pc_ppp: "GDP per capita",
  health_exp_current_gdp: "health spending (% of GDP)",
  health_exp_gov_gdp: "government health spending (% of GDP)",
  health_exp_private_share: "private share of health spending",
  health_exp_oop_share: "out-of-pocket share of health spending",
  health_exp_gov_share_of_gge: "health share of government spending",
  health_exp_gov_pc_ppp: "government health spending per capita",
  gg_net_lending_gdp: "government net lending/borrowing (% of GDP)",
  gg_gross_debt_gdp: "government gross debt (% of GDP)",
  gg_revenue_gdp: "government revenue (% of GDP)",
  gg_expenditure_gdp: "government expenditure (% of GDP)",
  gfcf_gdp: "investment rate (% of GDP)",
  hicp_index: "HICP inflation",
  eur_exchange_rate: "exchange rate against the euro",
  unemployment_rate: "unemployment rate",
  employment_rate: "employment rate",
  aic_pc_pps_eu: "actual individual consumption per capita",
  gdp_pc_pps_eu: "GDP per capita (PPS)",
  gini: "Gini coefficient",
  arope: "at-risk-of-poverty-or-social-exclusion rate",
  edu_exp_gdp: "education spending (% of GDP)",
  net_migration_per_1000: "net migration per 1,000 population",
  wgi_corruption: "control of corruption",
  wgi_rule_of_law: "rule of law",
  wgi_gov_effectiveness: "government effectiveness",
  wgi_voice: "voice and accountability",
  wgi_reg_quality: "regulatory quality",
  wgi_pol_stability: "political stability",
};

/** National currency codes, for the exchange rate columns. */
export const CURRENCY: Record<string, string> = { HUN: "HUF", CZE: "CZK", POL: "PLN" };

export const MARK = { unqualified: "‡", reconstructed: "†", notes: "§" } as const;

const NOTE_LABELS: Record<string, string> = {
  break_in_series: "break in series",
  estimated: "estimated",
  preliminary: "preliminary",
  other: "other note",
};

/**
 * Inherited notes as text, naming the input each came from. `label` is the statistic's
 * own indicator; `year` is given when the notes are on that single year's inputs.
 *   [{country: "POL", codes: ["estimated", "preliminary"]}], "fertility"
 *     -> "PL fertility: estimated, preliminary"
 *   [{country: "POL", codes: ["estimated"], via: "population"}], "GDP per capita", 2025
 *     -> "PL population 2025: estimated, inherited by GDP per capita"
 */
export function notesText(
  notes: { country: string; codes: string[]; via?: string }[],
  label: string,
  year?: number,
): string {
  return notes
    .map((n) => {
      const input = n.via ? (INDICATOR_LABELS[n.via] ?? n.via) : label;
      const codes = n.codes.map((c) => NOTE_LABELS[c] ?? c).join(", ");
      const where = `${COUNTRY_SHORT[n.country] ?? n.country} ${input}${year === undefined ? "" : ` ${year}`}`;
      return `${where}: ${codes}${n.via ? `, inherited by ${label}` : ""}`;
    })
    .join("; ");
}
