import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CabinetsSection } from "../../../components/CabinetsSection.tsx";
import { DemographySection } from "../../../components/DemographySection.tsx";
import { EconomyExtras } from "../../../components/EconomyExtras.tsx";
import { EconomySection } from "../../../components/EconomySection.tsx";
import { EducationGovernanceSection } from "../../../components/EducationGovernanceSection.tsx";
import { HealthSection } from "../../../components/HealthSection.tsx";
import { LabourSection } from "../../../components/LabourSection.tsx";
import { PublicFinanceSection } from "../../../components/PublicFinanceSection.tsx";
import { LivingStandardsSection } from "../../../components/LivingStandardsSection.tsx";
import {
  cabinetRegister,
  cabinetYears,
  cabinets,
  demographyData,
  economyExtraData,
  educationGovernanceData,
  gdpVsPeers,
  healthData,
  labourData,
  livingStandardsData,
  partyDisplayNames,
  peerGroupsOf,
  publicFinanceData,
  vintages,
} from "../../../lib/data.ts";
import { COUNTRY_NAMES, MARK, SOURCE_NAMES, fixed2, longDate, notesText } from "../../../lib/format.ts";

const COUNTRY = "HUN";
const PEER_GROUP = "V4";

export const metadata: Metadata = {
  title: "Hungary",
  description:
    "Hungary compared with the other Visegrád countries: economy, labour, demography, health, public finance, living standards, education and governance, by year and by cabinet.",
};

/**
 * One page section. Everything is in the static HTML and reachable by the nav bar's
 * anchor links (#economy, #labour, …) without any script. scroll-margin keeps the
 * heading clear of the sticky nav bar when a link jumps to it.
 */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="mb-10 scroll-mt-14">
      <h2 id={`${id}-heading`} className="mb-3 border-b-2 border-[var(--rule)] pb-1 text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const SECTIONS = [
  { id: "economy", title: "Economy" },
  { id: "labour", title: "Labour" },
  { id: "demography", title: "Demography" },
  { id: "health", title: "Health" },
  { id: "publicfinance", title: "Public finance" },
  { id: "living-standards", title: "Living standards" },
  { id: "education-governance", title: "Education and governance" },
  { id: "cabinets", title: "Cabinets" },
] as const;

export default function HungaryPage() {
  const cabs = cabinets();
  const years = cabinetYears(COUNTRY);
  const groups = peerGroupsOf(COUNTRY);
  const group = groups.find((g) => g.key === PEER_GROUP);
  if (!group) throw new Error(`${COUNTRY} is not in peer group ${PEER_GROUP}`);
  const gdp = gdpVsPeers(COUNTRY, PEER_GROUP);
  const register = cabinetRegister();

  const current = gdp.growthByCabinet.records.find((c) => c.end_date === null);
  const currentCabinet = current ? cabs.get(current.cabinet_key) : undefined;
  if (!currentCabinet) throw new Error("No cabinet in office");
  const latestLevel = gdp.level[gdp.level.length - 1];
  if (!latestLevel) throw new Error("No GDP per capita level index");

  const facts: [string, ReactNode][] = [
    [
      "Peer groups",
      groups.map((g) => `${g.key} (${g.members.map((m) => COUNTRY_NAMES[m] ?? m).join(", ")})`).join("; "),
    ],
    [
      "Current cabinet",
      <span key="c" title={currentCabinet.fullName}>
        {currentCabinet.displayName}, formed {longDate(currentCabinet.formationDate)}
      </span>,
    ],
    [
      `GDP per capita level vs ${PEER_GROUP}`,
      <span key="l" data-cell="header-level">
        {fixed2(latestLevel.index)}
        {latestLevel.notes_inherited && (
          <span className="mark" title={`Inherited source notes: ${notesText(latestLevel.notes_inherited, "GDP per capita", latestLevel.year)}`}>
            {" "}
            {MARK.notes}
          </span>
        )}{" "}
        in {latestLevel.year} ({PEER_GROUP} excl. Hungary = 100)
      </span>,
    ],
    [
      "Data vintages",
      vintages(COUNTRY)
        .map((v) => `${SOURCE_NAMES[v.source] ?? v.source} ${v.vintages.map(longDate).join(", ")}`)
        .join(" · "),
    ],
  ];

  return (
    <div>
      <div className="mb-3 rounded border border-[var(--rule)] bg-[var(--band)] px-4 py-3">
        <h1 className="mb-2 text-2xl font-bold">Hungary</h1>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-0.5 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-semibold">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <nav aria-label="Sections" className="sticky top-0 z-30 -mx-4 mb-5 border-b border-[var(--rule)] bg-[var(--bg)] px-4 py-2">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
          {SECTIONS.map((sec) => (
            <li key={sec.id}>
              <a href={`#${sec.id}`} className="text-[var(--accent)] hover:underline">
                {sec.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <Section id="economy" title="Economy">
        <EconomySection data={gdp} cabinets={cabs} cabinetYears={years} peerGroup={group} country={COUNTRY} />
        <EconomyExtras
          data={economyExtraData(COUNTRY, PEER_GROUP)}
          cabinets={cabs}
          cabinetYears={years}
          peerGroup={group}
          country={COUNTRY}
        />
      </Section>
      <Section id="labour" title="Labour">
        <LabourSection data={labourData(COUNTRY, PEER_GROUP)} cabinets={cabs} cabinetYears={years} peerGroup={group} country={COUNTRY} />
      </Section>
      <Section id="demography" title="Demography">
        <DemographySection
          data={demographyData(COUNTRY, PEER_GROUP)}
          cabinets={cabs}
          cabinetYears={years}
          terms={gdp.growthByCabinet.records}
          peerGroup={group}
          country={COUNTRY}
        />
      </Section>
      <Section id="health" title="Health">
        <HealthSection data={healthData(COUNTRY, PEER_GROUP)} cabinets={cabs} cabinetYears={years} peerGroup={group} country={COUNTRY} />
      </Section>
      <Section id="publicfinance" title="Public finance">
        <PublicFinanceSection
          data={publicFinanceData(COUNTRY, PEER_GROUP)}
          cabinets={cabs}
          cabinetYears={years}
          peerGroup={group}
          country={COUNTRY}
        />
      </Section>
      <Section id="living-standards" title="Living standards">
        <LivingStandardsSection
          data={livingStandardsData(COUNTRY, PEER_GROUP)}
          cabinets={cabs}
          cabinetYears={years}
          peerGroup={group}
          country={COUNTRY}
        />
      </Section>
      <Section id="education-governance" title="Education and governance">
        <EducationGovernanceSection
          data={educationGovernanceData(COUNTRY, PEER_GROUP)}
          cabinets={cabs}
          cabinetYears={years}
          peerGroup={group}
          country={COUNTRY}
        />
      </Section>
      <Section id="cabinets" title="Cabinets">
        <CabinetsSection register={register.records} cabinets={cabs} partyNames={partyDisplayNames()} asOf={register.as_of} />
      </Section>
    </div>
  );
}
