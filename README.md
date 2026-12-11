# Truffle

[truffle.adrianlam.com](https://truffle.adrianlam.com): [CyberChef](https://gchq.github.io/CyberChef/), the Cyber Swiss Army Knife, in the adrianlam.com look. It replaces the plain CyberChef at tools.adrianlam.com.

CyberChef itself is not forked or edited. Each build downloads GCHQ's official release zip, checks its SHA-256, serves CyberChef's files as they are, and adds the shared app switcher (with the theme and shortcuts buttons), the app icon and name, and the icons to its page. A weekly workflow opens a PR when CyberChef has a new release, so bug fixes and new operations arrive by merging one PR.

## Features

- Every CyberChef operation, recipe, keyboard shortcut and URL (`#recipe=…&input=…` links work as on the official site).
- No site bar, like the other apps: CyberChef's own banner row is the header, with Truffle's icon and name at its left (the shared `.mini-brand`) and the shared app switcher in the top-right corner. The light / dark / system toggle and the `?` shortcuts button sit in the switcher's popover.
- CyberChef's own UI restyled like the other apps: shared colours, font and blue accent in light and dark, plain operation rows, recipe steps as rounded blue-tinted cards, rounded Bake button and search box. The shared toggle and CyberChef's own theme menu stay in step; its other themes (Geocities, Solarized) still work from CyberChef's Options.
- `?solo` hides the icon and name and the switcher, like the other apps.
- The CyberChef credit in the `?` dialog and on the app name's tooltip, (CyberChef's Download, About / Support and Last build items are hidden from its header), its licence and a NOTICE listing what's changed.
- A strict Content Security Policy (CyberChef's inline scripts allowed by hash, worked out at build time) and no analytics.

## Run it locally

```sh
node tools/build.mjs       # Node 22, no npm install needed; writes dist/
node tools/serve.mjs       # http://127.0.0.1:8787/ with dist/_headers applied
```

### How the build works

| Path | What it is |
| --- | --- |
| `upstream.json` | The pinned CyberChef release: tag, commit, zip URL and SHA-256 |
| `tools/build.mjs` | Downloads (or reuses `.cache/`) and checks the zip, writes `dist/` |
| `public/index.html` | Not served as is: its marked `truffle:head`, `truffle:body` and `truffle:brand` blocks (shared head tags; switcher and shortcuts data; app icon and name) are inserted into CyberChef's page |
| `public/truffle/truffle.css` | Points CyberChef's theme variables at the shared tokens and turns CyberChef's banner into the app header |
| `public/truffle/truffle.js` | Keeps CyberChef's theme in step with the shared toggle |
| `public/_headers` | Cache rules and the CSP (the build fills in the inline-script hashes) |
| `public/` (the rest) | Copied as is: shared script, icons, manifest, NOTICE, CyberChef's licence |
| `tools/update-upstream.mjs` | Points `upstream.json` at a newer release |

Only CyberChef's page (`CyberChef_vX.html` in the zip, served as `index.html`) is changed: the blocks go in at `</head>`, `<body>` and the start of the banner row, the favicon is swapped, the title set, and the "Download CyberChef" link points at the official zip. If CyberChef's page changes so one of those spots is missing, the build fails rather than shipping a half-styled page. The zip's `.br`/`.gz` copies are left out (Cloudflare compresses responses itself).

## Tests

```sh
node .github/mini-style-check.mjs
npm install --no-save --no-package-lock playwright-core@1
CHROME=$(which google-chrome) node .github/smoke.mjs
```

The smoke test serves `dist/` under its real headers and checks in Chrome that CyberChef loads and bakes (To Base64, and SHA2, which loads a module in a worker) with no CSP violations, that the live shared stylesheet and switcher load under the CSP, that the icon, name, credit and switcher buttons are there, that the toggle drives CyberChef's theme both ways, and the `?solo` and narrow-window layouts. CI (`.github/workflows/test.yml`) runs the style check, the build, the smoke test and `wrangler deploy --dry-run` on every push.

## Deploy

Cloudflare Worker `truffle` with static assets, deployed by Workers Builds from `main`:

- Build command: `node tools/build.mjs`
- Deploy command: `npx wrangler deploy`

`wrangler.jsonc` serves `dist/` with no workers.dev address or preview URLs; the custom domain is truffle.adrianlam.com.

### Updating CyberChef

`.github/workflows/upstream.yml` runs every Monday morning (and from the Actions tab, optionally for a specific tag). When there's a new release it updates `upstream.json` and the licence copy, builds, runs the smoke test and opens a **CyberChef X.Y.Z** PR with links to the release notes. Merge it to deploy. It needs *Settings > Actions > General > Allow GitHub Actions to create and approve pull requests*.

By hand: `node tools/update-upstream.mjs` (or `… v11.8.0`), then build and test.

## Shared look

From mini-apps-shared 1.2.0, like the other apps: the live stylesheet `https://adrianlam.com/shared/1/mini.css` (colours, app icon and name, dialog, switcher), the switcher list in an iframe from `https://adrianlam.com/apps/`, and a copy of `shared/mini.1.2.0.js` in `public/shared/` kept by the template's `sync.sh` and checked by `.github/mini-style-check.mjs`. Truffle is in the template's `apps.txt`, so template changes arrive as a sync PR. Icons follow the app icon family (dog with a blue wrench badge), version `v1`.

## Credits and licence

CyberChef is Crown Copyright (GCHQ) and licensed under the [Apache License 2.0](public/licenses/CyberChef-LICENSE.txt). This site serves the official release unchanged apart from the page changes listed above and in [NOTICE.txt](public/NOTICE.txt). It is an independent copy, not affiliated with or endorsed by GCHQ.
