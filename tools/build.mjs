#!/usr/bin/env node
// Builds dist/: the official CyberChef release named in upstream.json, with
// the shared adrianlam.com look added around it.
//
//   node tools/build.mjs            download (or reuse .cache/), verify, build
//   node tools/build.mjs --zip F    use a local copy of the release zip
//
// CyberChef's own files are copied byte for byte. Only its index page is
// changed, by inserting the marked head and body blocks of public/index.html
// (shared bar, switcher, icons, our CSS and JS). If CyberChef's page ever
// changes so an insertion point is missing, the build fails instead of
// shipping a half-styled page.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { readZip } from "./unzip.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const CACHE = join(ROOT, ".cache");
const APP_NAME = "Truffle";

const up = JSON.parse(readFileSync(join(ROOT, "upstream.json"), "utf8"));
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const short = (buf) => sha256(buf).slice(0, 10);

async function getZip() {
  const i = process.argv.indexOf("--zip");
  if (i > 0) return readFileSync(process.argv[i + 1]);
  const cached = join(CACHE, up.asset);
  if (existsSync(cached)) {
    const buf = readFileSync(cached);
    if (sha256(buf) === up.sha256) return buf;
  }
  console.log(`Downloading ${up.url}`);
  const res = await fetch(up.url, { redirect: "follow" });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cached, buf);
  return buf;
}

// Insert `text` once at a marker that must appear exactly once.
function insertAt(html, marker, text, where) {
  const first = html.indexOf(marker);
  if (first < 0 || html.indexOf(marker, first + 1) >= 0) {
    throw new Error(`CyberChef's page changed: expected exactly one ${JSON.stringify(marker)}. Update tools/build.mjs.`);
  }
  const at = where === "after" ? first + marker.length : first;
  return html.slice(0, at) + text + html.slice(at);
}

const fill = (tpl, vars) => tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => {
  if (!(k in vars)) throw new Error(`no value for ${m}`);
  return vars[k];
});

const zip = await getZip();
const got = sha256(zip);
if (got !== up.sha256) throw new Error(`release zip checksum mismatch: got ${got}, upstream.json says ${up.sha256}`);

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

// 1. CyberChef's files, unchanged. The .br/.gz copies are left out: Cloudflare
//    compresses on the fly and they would double the upload.
const pageName = `CyberChef_v${up.version}.html`;
let page = null;
let count = 0;
for (const { name, data } of readZip(zip)) {
  const clean = normalize(name);
  if (clean.startsWith("..") || clean.startsWith(sep) || clean.includes(`..${sep}`)) throw new Error(`unsafe path in zip: ${name}`);
  if (/\.(br|gz)$/.test(clean)) continue;
  if (clean === pageName) { page = data.toString("utf8"); continue; }
  const out = join(DIST, clean);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, data);
  count++;
}
if (!page) throw new Error(`${pageName} not found in the release zip`);
if (existsSync(join(DIST, "index.html"))) throw new Error("the release zip now has its own index.html; check tools/build.mjs");

// 2. Our files from public/: shared script, icons, manifest, licence notices.
//    index.html and _headers there are templates (filled in below), and the
//    truffle/ sources are copied under hashed names instead.
const PUB = join(ROOT, "public");
cpSync(PUB, DIST, {
  recursive: true,
  filter: (src) => ![join(PUB, "index.html"), join(PUB, "_headers"), join(PUB, "truffle")].includes(src),
});

// 3. Our CSS and JS, named by content hash so they can be cached for a year.
mkdirSync(join(DIST, "truffle"), { recursive: true });
const hashed = {};
for (const file of ["truffle.css", "truffle.js"]) {
  const buf = readFileSync(join(PUB, "truffle", file));
  hashed[file] = file.replace(/\.(\w+)$/, `.${short(buf)}.$1`);
  writeFileSync(join(DIST, "truffle", hashed[file]), buf);
}

// 4. The page: CyberChef's index with the marked blocks of public/index.html
//    inserted.
const help = {
  groups: [
    ["CyberChef (Alt is Option on a Mac)", [
      ["Ctrl+Alt+Space", "Bake"],
      ["Ctrl+Alt+'", "Step through the recipe"],
      ["Ctrl+Alt+F", "Search operations"],
      ["Ctrl+Alt+I", "Go to the input"],
      ["Ctrl+Alt+O", "Go to the output"],
      ["Ctrl+Alt+B", "Set or clear a breakpoint"],
      ["Ctrl+Alt+D", "Disable or enable an operation"],
      ["Ctrl+Alt+C", "Clear the recipe"],
    ]],
  ],
  credits: `Truffle is powered by CyberChef ${up.version} by GCHQ (Crown Copyright), Apache License 2.0. The official release, unchanged; licence and notice at /NOTICE.txt. All of CyberChef's shortcuts are under About / Support, Keybindings.`,
};
const vars = {
  APP_NAME,
  VERSION: up.version,
  HELP_JSON: JSON.stringify(help).replace(/</g, "\\u003c"),
};
const template = readFileSync(join(PUB, "index.html"), "utf8");
function block(name) {
  const m = template.match(new RegExp(`<!-- truffle:${name} -->\\n([\\s\\S]*?)\\s*<!-- /truffle:${name} -->`));
  if (!m) throw new Error(`public/index.html has no truffle:${name} block`);
  let text = fill(m[1].replace(/^  /gm, ""), vars);
  for (const [file, name2] of Object.entries(hashed)) {
    if (!text.includes(`truffle/${file}"`) && name === "head") throw new Error(`head block doesn't load truffle/${file}`);
    text = text.split(`truffle/${file}"`).join(`truffle/${name2}"`);
  }
  return text + "\n";
}
const head = block("head");
const body = block("body");
const brand = block("brand");
const miniJs = (head.match(/shared\/(mini\.\d+\.\d+\.\d+\.js)/) || [])[1];
if (!miniJs || !existsSync(join(PUB, "shared", miniJs))) throw new Error("head block must load a shared/mini.X.Y.Z.js that exists in public/shared/");

// Our icons replace CyberChef's favicon (the file itself is still served).
const iconLink = page.match(/<link rel=icon type=image\/ico href=assets\/[\w.]+\.ico>/);
if (!iconLink) throw new Error("CyberChef's page changed: favicon link not found. Update tools/build.mjs.");
page = page.replace(iconLink[0], "");
page = page.replace(/<title>CyberChef<\/title>/, `<title>${APP_NAME}: CyberChef ${up.version}</title>`);
page = insertAt(page, "</head>", head, "before");
page = insertAt(page, "<body>", body, "after");
// The app icon and name, like the other apps' headers, at the left of
// CyberChef's banner row (which keeps its Download link after it).
page = insertAt(page, "<div id=banner class=row><div class=col style=text-align:left;padding-left:10px>", brand, "after");
// The "Download CyberChef" dialog links to a zip next to the page; point it at
// the official release instead (we don't host the zip).
page = page.split(`href=${up.asset}`).join(`href="${up.url}"`);
writeFileSync(join(DIST, "index.html"), page);

// 5. _headers, with a CSP hash for each of CyberChef's inline scripts.
const hashes = [];
for (const m of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  const [, attrs, code] = m;
  if (/\bsrc=/.test(attrs) || /application\/json/.test(attrs) || !code) continue;
  hashes.push(`'sha256-${createHash("sha256").update(code, "utf8").digest("base64")}'`);
}
if (hashes.length === 0) throw new Error("expected CyberChef's inline scripts in the page");
// Several bundled libraries (Handlebars templates, protobuf.js, some parsers)
// compile code at run time, so 'unsafe-eval' stays on to keep every operation
// working. Inline scripts are still limited to CyberChef's own, by hash.
const EVAL = true;
writeFileSync(join(DIST, "_headers"), fill(readFileSync(join(PUB, "_headers"), "utf8"), {
  SCRIPT_HASHES: hashes.join(" "),
  EVAL: EVAL ? " 'unsafe-eval'" : "",
  EVAL_NOTE: EVAL ? "and 'unsafe-eval' (some operations compile code at run time)." : "(Tesseract OCR).",
}));

// 6. Record what was built (also handy when debugging the live site).
writeFileSync(join(DIST, "upstream.json"), JSON.stringify({ ...up, built: new Date().toISOString() }, null, 2) + "\n");

console.log(`Built dist/ from CyberChef ${up.tag}: ${count} upstream files, ${hashed["truffle.css"]}, ${hashed["truffle.js"]}, shared/${miniJs}`);
