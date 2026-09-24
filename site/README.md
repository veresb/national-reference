Run `npm install` at the repo root before building the site: the site's build uses the root's TypeScript.

# Site

The national-reference website: Next.js (App Router) with a static export, TypeScript
(strict) and Tailwind CSS. It lives in its own package so the data scripts, checks and npm
commands at the repo root are unaffected.

```
cd site
npm install            # once
npm run dev            # dev server at http://localhost:3000/countries/hungary
npm run build          # type-check, static export to site/out/, then the rendering checks
```

Pages read `../data/processed` (and `../data/manual` for cabinet names and peer groups) at
build time through `lib/data.ts`. Files are located through the published index files
(`growth_vs_peers.index.json`, `level_vs_peers.index.json`). The site selects and formats
values; it never computes a statistic. After changing data, re-run the data layer at the root
(`npm run build` there must pass), then rebuild the site.

`out/` is plain static HTML: serve it with any static file server, e.g.
`python3 -m http.server -d out` and open `/countries/hungary.html`.

**Rendering checks** (`scripts/check-render.ts`, run by `npm run build`) read the exported HTML
for `/countries/hungary` and assert values already validated in the data layer (18 checks: Economy, Labour and Demography tabs, plus the Demography earlier-years rows). Cells are
located by `data-year`, `data-cabinet` and `data-cell` attributes. They check rendering, not
computation.
