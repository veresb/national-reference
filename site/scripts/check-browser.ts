/**
 * Browser checks on the static export (`npm run verify:browser`, after `npm run build`).
 *
 * Serves site/out/ over a local static server and loads /countries/hungary/ in headless
 * Chrome, once with JavaScript disabled and once enabled. In each run it checks that the
 * eight section headings and a value from each section are present and visible, that
 * every nav link jumps to its section (a real mouse click, then the heading must be in
 * view below the sticky nav bar), that the earlier-years <details> element opens, and
 * that no request fails. Needs Google Chrome; set CHROME_PATH if it is not in the default
 * macOS location. Node built-ins only.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const OUT = join(import.meta.dirname, "..", "out");
const CHROME = process.env["CHROME_PATH"] ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PAGE_PATH = "/countries/hungary/";
const SECTIONS = [
  { id: "economy", title: "Economy", value: { selector: '#economy-standard tr[data-year="2015"] [data-cell="std-gdp-pc"]', text: "31,486" } },
  { id: "labour", title: "Labour", value: { selector: '#labour-standard tr[data-year="2015"] [data-cell="ls-gross"]', text: "247,924" } },
  { id: "demography", title: "Demography", value: { selector: '#demography-standard tr[data-year="2015"] [data-cell="ds-tfr"]', text: "1.46" } },
  { id: "health", title: "Health", value: { selector: '#health-standard tr[data-year="2015"] [data-cell="hs-gov"]', text: "4.64" } },
  { id: "publicfinance", title: "Public finance", value: { selector: '#publicfinance-standard tr[data-year="2015"] [data-cell="ps-debt"]', text: "75.72" } },
  { id: "living-standards", title: "Living standards", value: { selector: '#living-standard tr[data-year="2015"] [data-cell="ws-aic"]', text: "63" } },
  { id: "education-governance", title: "Education and governance", value: { selector: '#edugov-standard tr[data-year="2015"] [data-cell="es-edu"]', text: "4.49" } },
  { id: "cabinets", title: "Cabinets", value: { selector: '#cabinets-register tr[data-cabinet="HUN-2026-magyar"] [data-cell="formed"]', text: "2026-05-13" } },
];

if (!existsSync(CHROME)) {
  console.error(`Chrome not found at ${CHROME}; set CHROME_PATH`);
  process.exit(1);
}

// ---- a plain static server over out/: directories redirect to a trailing slash and serve index.html ----
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  let file = normalize(join(OUT, path));
  if (!file.startsWith(OUT)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith("/")) return res.writeHead(301, { location: `${path}/` }).end();
    file = join(file, "index.html");
  }
  if (!existsSync(file)) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const port = (server.address() as { port: number }).port;

// ---- headless Chrome over the DevTools protocol ----
const profile = mkdtempSync(join(tmpdir(), "nr-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=1280,900", "about:blank"], {
  stdio: ["ignore", "ignore", "pipe"],
});
const wsBrowser = await new Promise<string>((resolve, reject) => {
  let buf = "";
  chrome.stderr.on("data", (d: Buffer) => {
    buf += d.toString();
    const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
    if (m) resolve(m[1]!);
  });
  setTimeout(() => reject(new Error("Chrome did not start")), 15000);
});
const devtools = `http://${new URL(wsBrowser).host}`;

const failures: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run(js: boolean): Promise<void> {
  const mode = js ? "JavaScript enabled" : "JavaScript disabled";
  const target = (await (await fetch(`${devtools}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let nextId = 0;
  const pending = new Map<number, (m: { result?: Record<string, unknown> }) => void>();
  const events: { method: string; params: Record<string, any> }[] = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)!(m);
      pending.delete(m.id);
    } else if (m.method) events.push(m);
  });
  const send = (method: string, params: object = {}) =>
    new Promise<{ result?: Record<string, any> }>((r) => {
      const id = ++nextId;
      pending.set(id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  // DevTools evaluation still runs when the page's own scripts are disabled.
  const evaluate = async <T,>(expression: string): Promise<T> =>
    (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.["result"]?.value as T;
  const check = (ok: boolean, label: string, detail = "") => {
    if (ok) console.log(`check: [${mode}] ${label} OK`);
    else failures.push(`[${mode}] ${label}${detail ? `: ${detail}` : ""}`);
  };
  const click = async (selector: string) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center" })`);
    await sleep(100);
    const box = await evaluate<{ x: number; y: number } | null>(
      `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.x + Math.min(r.width / 2, 20), y: r.y + r.height / 2 } : null; })()`,
    );
    if (!box) return false;
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
    }
    await sleep(400);
    return true;
  };
  const visible = (selector: string) =>
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; })()`;

  await send("Page.enable");
  await send("Network.enable");
  await send("Runtime.enable");
  await send("Emulation.setScriptExecutionDisabled", { value: !js });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}${PAGE_PATH}` });
  for (let i = 0; i < 50 && !events.some((e) => e.method === "Page.loadEventFired"); i++) await sleep(100);
  await sleep(js ? 1500 : 300);

  const scriptsRan = await evaluate<boolean>(`!!Object.keys(document.getElementById("economy-heading") ?? {}).length || typeof window.__next_f !== "undefined"`);
  check(scriptsRan === js, `page scripts ${js ? "ran" : "did not run"}`, `window.__next_f defined = ${scriptsRan}`);

  for (const s of SECTIONS) {
    const heading = await evaluate<string | null>(`document.getElementById("${s.id}-heading")?.textContent ?? null`);
    check(heading === s.title && (await evaluate<boolean>(visible(`#${s.id}-heading`))), `section heading "${s.title}" present and visible`, `found ${JSON.stringify(heading)}`);
    const text = await evaluate<string | null>(`document.querySelector(${JSON.stringify(s.value.selector)})?.textContent ?? null`);
    check(
      !!text?.includes(s.value.text) && (await evaluate<boolean>(visible(s.value.selector))),
      `${s.title} value "${s.value.text}" present and visible`,
      `found ${JSON.stringify(text)}`,
    );
  }

  for (const s of SECTIONS) {
    await evaluate(`window.scrollTo(0, 0)`);
    await sleep(100);
    const clicked = await click(`nav a[href="#${s.id}"]`);
    const state = await evaluate<{ hash: string; top: number; navBottom: number; viewport: number }>(
      `({ hash: location.hash, top: document.getElementById("${s.id}-heading").getBoundingClientRect().top, navBottom: document.querySelector("nav[aria-label=Sections]").getBoundingClientRect().bottom, viewport: innerHeight })`,
    );
    const inView = state.top >= state.navBottom - 1 && state.top < state.viewport;
    // The last section is short: the page may bottom out before its heading reaches the top.
    check(clicked && state.hash === `#${s.id}` && inView, `nav link #${s.id} jumps to its section`, JSON.stringify(state));
  }

  const summary = "#demography-standard-earlier > summary";
  const before = await evaluate<boolean>(`document.getElementById("demography-standard-earlier").open`);
  await click(summary);
  const after = await evaluate<boolean>(`document.getElementById("demography-standard-earlier").open`);
  const row1960 = await evaluate<boolean>(visible(`#demography-standard-early tr[data-year="1960"]`));
  check(!before && after && row1960, "earlier-years details opens and shows 1960", `open before ${before}, after ${after}, 1960 visible ${row1960}`);

  const urls = new Map(events.filter((e) => e.method === "Network.requestWillBeSent").map((e) => [e.params["requestId"], e.params["request"].url]));
  // With scripts disabled, Chrome itself blocks script downloads (blockedReason "csp");
  // those are expected. Everything else, stylesheet and icon included, must load.
  const blockedScript = (e: { params: Record<string, any> }) =>
    !js && e.params["blockedReason"] === "csp" && String(urls.get(e.params["requestId"])).endsWith(".js");
  const failed = [
    ...events
      .filter((e) => e.method === "Network.loadingFailed" && !blockedScript(e))
      .map((e) => `${urls.get(e.params["requestId"])} -> ${e.params["errorText"]}${e.params["blockedReason"] ? ` (${e.params["blockedReason"]})` : ""}`),
    ...events
      .filter((e) => e.method === "Network.responseReceived" && e.params["response"].status >= 400)
      .map((e) => `${e.params["response"].url} -> HTTP ${e.params["response"].status}`),
  ];
  const blocked = events.filter((e) => e.method === "Network.loadingFailed" && blockedScript(e)).length;
  check(failed.length === 0, `no failed requests${js ? "" : ` (${blocked} script request(s) blocked by disabling JavaScript, as expected)`}`, failed.join("; "));
  ws.close();
}

try {
  await run(false);
  await run(true);
} finally {
  const exited = new Promise((r) => chrome.once("exit", r));
  chrome.kill();
  await exited;
  server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

if (failures.length > 0) {
  console.error(`Browser checks failed:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
