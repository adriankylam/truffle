// Smoke test: serve dist/ under its real headers, open it in Chrome and check
// that CyberChef loads and bakes under our CSP, that the app icon and name,
// switcher (with theme and shortcuts buttons) are there, and that the theme toggle drives CyberChef.
//
//   CHROME=$(which google-chrome) node .github/smoke.mjs   (CI)
//   node .github/smoke.mjs                                  (with playwright installed)
//   SHOTS=dir node .github/smoke.mjs                        (also save screenshots)
import { start } from "../tools/serve.mjs";

let pw;
try { pw = await import("playwright-core"); } catch { pw = await import("playwright"); }
const chromium = pw.chromium || pw.default.chromium;

const PORT = 8790;
const BASE = `http://127.0.0.1:${PORT}/`;
const server = await start(PORT);
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const failures = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures.push(what); };

async function open(url, opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...opts });
  // adrianlam.com only lets *.adrianlam.com frame the switcher list (and may
  // turn away CI runners), so stand in for it here. Our CSP still decides
  // whether the iframe may load at all.
  await page.route("https://adrianlam.com/apps/**", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><a href="https://kibble.adrianlam.com/">Kibble</a>' }));
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.app && document.getElementById("loader-wrapper") === null, null, { timeout: 60000 });
  return { page, errors };
}

const output = (page) => page.evaluate(() => document.querySelector("#output-text .cm-content")?.innerText.trim());

try {
  // 1. Loads and bakes a simple recipe, and one that needs a module in a worker.
  const recipe = "#recipe=To_Base64('A-Za-z0-9%2B/%3D')&input=aGVsbG8";
  const { page, errors } = await open(BASE + recipe);
  await page.waitForFunction(() => document.querySelector("#output-text .cm-content")?.innerText.trim() === "aGVsbG8=", null, { timeout: 30000 }).catch(() => {});
  check(await output(page) === "aGVsbG8=", "To Base64 bakes (hello -> aGVsbG8=)");

  await page.evaluate(() => { location.hash = "#recipe=SHA2('256',64,160)&input=aGVsbG8"; });
  await page.reload();
  await page.waitForFunction(() => window.app && document.getElementById("loader-wrapper") === null, null, { timeout: 60000 });
  const sha = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
  await page.waitForFunction((s) => document.querySelector("#output-text .cm-content")?.innerText.trim() === s, sha, { timeout: 30000 }).catch(() => {});
  check(await output(page) === sha, "SHA2 bakes (Crypto module loads in the worker)");

  // 2. The shared look is there.
  check(await page.locator(".mini-bar").count() === 0, "no site bar");
  check(await page.locator(".mini-apps--corner summary").isVisible(), "app switcher visible");
  check(await page.locator("#banner .mini-brand .mini-brand-icon").isVisible(), "app icon in CyberChef's banner");
  check((await page.locator("#banner .mini-brand-name").innerText()) === "Truffle", "app name Truffle beside it");
  check(/CyberChef/.test(await page.locator("#banner .mini-brand").getAttribute("title")) && /CyberChef .* GCHQ/.test(await page.evaluate(() => document.getElementById("mini-help").textContent)), "CyberChef credit (brand title and shortcuts dialog)");
  const layout = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const sw = r(".mini-apps summary"), banner = r("#banner"), ws = r("#workspace-wrapper");
    const links = [...document.querySelectorAll("#banner > .col:last-child a")].every((a) => a.getBoundingClientRect().right <= sw.left);
    return { swInBanner: sw.bottom <= banner.bottom + 1, below: ws.top >= banner.bottom, links };
  });
  check(layout.swInBanner && layout.below && layout.links, `switcher sits in the banner, clear of its links (${JSON.stringify(layout)})`);
  check(await page.locator(".mini-apps-tools [data-mini-theme]").count() === 1 && await page.locator(".mini-apps-tools [data-mini-help]").count() === 1, "theme and shortcuts buttons in the switcher");
  const sheet = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--mini-accent").trim() !== "");
  check(sheet, "live shared stylesheet loaded");

  // The switcher's app list is an iframe from adrianlam.com (stood in for
  // above); our CSP must let it load.
  await page.locator(".mini-apps--corner summary").click();
  const frame = await (await page.waitForSelector(".mini-apps-menu iframe", { state: "visible" })).contentFrame();
  check(await frame.waitForSelector("a", { timeout: 10000 }).then(() => true, () => false), "app switcher list loads in its iframe");
  const fs = errors.filter((e) => /directive: "frame-src/.test(e) && !/^Framing ''/.test(e));
  check(fs.length === 0, `our CSP lets the switcher's iframe load${fs.length ? ": " + fs.join(" | ") : ""}`);
  await page.locator(".mini-apps--corner summary").click();

  // 3. Theme toggle drives CyberChef's theme.
  await page.evaluate(() => MiniTheme.set("dark"));
  check(await page.evaluate(() => document.documentElement.classList.contains("dark")), "dark toggle -> CyberChef dark theme");
  // The page, header and panes use the shared page background (--mini-bg),
  // like every other app, whatever CyberChef's own theme CSS says.
  const pageBg = () => page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.background = "var(--mini-bg)";
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const paint = (s) => { for (let e = document.querySelector(s); e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== "rgba(0, 0, 0, 0)") return c; } return "none"; };
    const bad = ["body", "#banner", "#operations", "#recipe", "#input-text", "#output-text", ".op-list li"].filter((s) => paint(s) !== want);
    return { want, bad };
  });
  let bgs = await pageBg();
  check(!bgs.bad.length, `dark: page, header and panes on --mini-bg ${bgs.want}${bgs.bad.length ? " (not: " + bgs.bad.join(", ") + ")" : ""}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dark.png` });
  await page.evaluate(() => MiniTheme.set("light"));
  check(await page.evaluate(() => document.documentElement.classList.contains("classic")), "light toggle -> CyberChef classic theme");
  bgs = await pageBg();
  check(!bgs.bad.length, `light: page, header and panes on --mini-bg ${bgs.want}${bgs.bad.length ? " (not: " + bgs.bad.join(", ") + ")" : ""}`);
  check(await page.evaluate(() => JSON.parse(localStorage.getItem("options")).theme) === "classic", "CyberChef's saved theme follows");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/light.png` });

  // CyberChef's own theme menu drives the shared toggle.
  await page.evaluate(() => { const s = document.getElementById("theme"); s.value = "dark"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  check(await page.evaluate(() => MiniTheme.get()) === "dark", "CyberChef theme menu -> shared toggle");

  // core-js (bundled in CyberChef) probes with a hidden javascript: iframe and
  // falls back cleanly when it is blocked ("Framing ''"); that one is expected.
  const expected = (e) => /^Framing ''/.test(e) || e.startsWith("[BGChefWorker]");
  const csp = errors.filter((e) => /Content Security Policy|Refused to/i.test(e) && !expected(e));
  check(csp.length === 0, `no CSP violations${csp.length ? ": " + csp.join(" | ") : ""}`);
  // CyberChef's background "magic" worker logs its own failed guesses as errors.
  const other = errors.filter((e) => !/Content Security Policy|Refused to/i.test(e) && !expected(e));
  check(other.length === 0, `no console errors${other.length ? ": " + other.join(" | ") : ""}`);
  await page.close();

  // 4. ?solo hides the icon and name and the switcher.
  const solo = await open(BASE + "?solo");
  check(!(await solo.page.locator(".mini-brand").isVisible()), "?solo hides the icon and name");
  check(!(await solo.page.locator(".mini-apps").isVisible()), "?solo hides the switcher");
  await solo.page.close();

  // 5. Narrow window: switcher clear of CyberChef's banner links.
  // The banner is one row at every width: no link wraps out of sight below
  // it, the app name is not cut off, and nothing sits under the switcher.
  for (const width of [1440, 1024, 800, 700, 375]) {
    const view = await open(BASE, { viewport: { width, height: 800 } });
    const bad = await view.page.evaluate(() => {
      const banner = document.getElementById("banner").getBoundingClientRect();
      const s = document.querySelector(".mini-apps summary").getBoundingClientRect();
      const want = ["#options", ".truffle-brand"];
      return want.filter((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return !r.width || r.top < banner.top - 1 || r.bottom > banner.bottom + 1 || r.right > s.left + 1;
      });
    });
    check(!bad.length, `${width}px: brand and Options inside the banner and clear of the switcher${bad.length ? " (" + bad.join(", ") + ")" : ""}`);
    if (width === 1440) {
      const hidden = await view.page.evaluate(() => [
        document.querySelector('#banner a[data-target="#download-modal"]'),
        document.getElementById("support"),
      ].every((e) => !e.offsetParent) && getComputedStyle(document.getElementById("notice-wrapper")).visibility === "hidden");
      check(hidden, "Download, About / Support and the Last build notice are hidden");
    }
    await view.page.close();
  }

  const narrow = await open(BASE, { viewport: { width: 600, height: 800 } });
  const clear = await narrow.page.evaluate(() => {
    const s = document.querySelector(".mini-apps summary").getBoundingClientRect();
    return [...document.querySelectorAll("#banner a")].filter((a) => a.offsetParent).every((a) => a.getBoundingClientRect().right <= s.left + 1);
  });
  check(clear, "narrow: banner links clear of the switcher");
  const rows = await narrow.page.evaluate(() => [...document.querySelectorAll("#banner > div")].every((d) => d.getBoundingClientRect().height === 56));
  check(rows, "narrow: the banner stays one 56px row (the shared header standard)");
  if (process.env.SHOTS) await narrow.page.screenshot({ path: `${process.env.SHOTS}/narrow.png` });
  await narrow.page.close();
} finally {
  await browser.close();
  server.close();
}

if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log("\nall smoke checks passed");
