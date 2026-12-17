import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const here = dirname(fileURLToPath(import.meta.url));

const config: NextConfig = {
  // Static export: every page is rendered at build time from data/processed; no server runtime.
  output: "export",
  // Write each page as <route>/index.html (countries/hungary/index.html), so a plain static
  // server resolves /countries/hungary/ to the page rather than to a directory.
  trailingSlash: true,
  // Served under a sub-path on GitHub Pages (/national-reference); empty locally.
  basePath: process.env["BASE_PATH"] ?? "",
  // The repo root, so pages can import the data layer's CSV parser and types from ../scripts/lib.
  turbopack: { root: join(here, "..") },
};

export default config;
