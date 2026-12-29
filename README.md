# Organisation Directory

A small Angular 22 screen for the ops team: find an organisation, check its status, add a new one.

- Live app: https://sakshiambi.github.io/org-directory/
- Repository: https://github.com/Sakshiambi/org-directory
- Decisions, conflict resolutions and the AI-tool declaration: [DECISIONS.md](DECISIONS.md)

## Run it

```bash
npm ci
npm start              # http://localhost:4200
npm run verify         # hardcoded-value check + unit tests + production build
```

Other scripts:

| Script | What it does |
|---|---|
| `npm run test:ci` | Unit tests (Vitest), single run |
| `npm run check:hardcoded` | Fails on raw colours/sizes outside `tokens.css`, visible template text, or missing translation keys |
| `npm run generate:fixture` | Regenerates `public/data/organisations.json` (137 records, seeded, quirks kept) |

## What to look at

| Path | Purpose |
|---|---|
| `src/app/organisations/normalise.ts` | The only place raw records are interpreted. Lossless fixes only, everything else flagged |
| `src/app/organisations/organisations-store.ts` | Signal store. Progressive, rate-limited loading (conflict 1) |
| `src/app/core/rate-limiter.ts` | Sliding-window limiter that mirrors the API's 5 req/min |
| `src/app/mock-api/mock-organisations-backend.ts` | Interceptor-based fake API: latency, ~15% failures, 25 per page, 429s |
| `src/app/organisations/directory/` | List page, URL-synced search, filter and sort, table |
| `src/app/organisations/status-badge/` | Dot + text label (conflict 2) |
| `src/app/organisations/create/` | Typed reactive form, errors on blur, error summary |
| `src/app/i18n/` + `public/i18n/en.json` | Translation service and pipe. Every visible string is in the JSON |
| `src/styles/tokens.css` | Design tokens. Change `--color-brand` to rebrand |

## Stack

Angular 22: standalone components, signals, `@if`/`@for`/`@switch`, `inject()`, typed non-nullable reactive forms, strict TypeScript and strict templates, zoneless.

## Deploying

`.github/workflows/ci-and-pages.yml` runs the checks and tests, builds with the right `--base-href`, and deploys `main` to GitHub Pages. Enable it once in the repo under **Settings → Pages → Source: GitHub Actions**. Hash routing means no server rewrites are needed. `dist/org-directory/browser` can also be dropped onto Netlify or Vercel as-is.
