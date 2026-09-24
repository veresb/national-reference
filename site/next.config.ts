import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const here = dirname(fileURLToPath(import.meta.url));

const config: NextConfig = {
  // Static export: every page is rendered at build time from data/processed; no server runtime.
  output: "export",
  // The repo root, so pages can import the data layer's CSV parser and types from ../scripts/lib.
  turbopack: { root: join(here, "..") },
};

export default config;
