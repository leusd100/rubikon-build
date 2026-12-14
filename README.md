# Rubikon Build

Marketing and lead-generation site for **Rubikon Build** — a family-run industrial construction
company (hangars, grain storage, steel structures, concrete, roofing) based in Dnipro, Ukraine.
Production: **https://rubikonbuild.com**

## Stack

This is **not** a plain Next.js app on Vercel. The actual runtime is:

- **[vinext](https://www.npmjs.com/package/vinext)** — a Next.js-API-compatible framework built on
  Vite (App Router, `next/image`, Metadata API, Route Handlers, Server Actions). Next.js itself is
  present as a dependency for its type surface, not as the execution engine.
- **Vite** as the build tool, via `@vitejs/plugin-react` and `@vitejs/plugin-rsc`.
- **Cloudflare Workers** as the deploy target, via `@cloudflare/vite-plugin`. Bindings (D1, secrets)
  are accessed with `import { env } from 'cloudflare:workers'` — no `getPlatformProxy()` or custom
  worker entry needed.
- **Tailwind CSS v4** (via `@tailwindcss/postcss`) alongside a hand-written design-token stylesheet
  in `app/globals.css`.
- **TypeScript**, strict mode.

## Local development

Scripts that actually exist in `package.json` — nothing below is invented:

```bash
pnpm install   # install dependencies
pnpm dev       # vinext dev — local dev server
pnpm build     # vinext build — production build
pnpm start     # vinext start — run a production build locally
pnpm lint      # eslint . --ignore-pattern dist --ignore-pattern .next
pnpm test:unit # Vitest tests for lead validation, idempotency, and rate limiting
pnpm test:e2e  # Playwright route, form-flow, and visual regression tests
pnpm typecheck # tsc --noEmit (part of the PR Fast Gate)
pnpm test:lighthouse # Lighthouse mobile quality budgets for /, /angary and /zernoskhovyshcha (requires pnpm build)
```

Install the Chromium browser once before the first local smoke-test run with
`pnpm exec playwright install chromium`. Which suites a change needs, and the PR Gate behind them, are described in
`docs/ci-tier-model.md`; Claude Code sessions follow `CLAUDE.md`.

Visual baselines cover the homepage hero, directions, team and inquiry sections, plus the
directions hub and representative cost/FAQ sections at 375, 768 and 1440px. After an intentional
visual change, the owner reviews the rendered diff first; Linux baselines then come from the CI
`changed-area-visual-diff` artifact of the same commit, never from a local refresh (docs/ci-tier-model.md →
Baselines are contracts).

Lighthouse CI (Nightly, or `pnpm test:lighthouse`) runs five mobile-emulated passes per profile against the
production build behind a compressing proxy (`scripts/perf/lhci-server.mjs`) and gates on the medians. The
budgets live in `lighthouserc.cjs` — the homepage keeps a 6 MB transfer ceiling for its autoplay hero, `/angary`
and `/zernoskhovyshcha` the strict 900 kB one. Unit tests additionally cap each responsive Home hero video asset at
5 MB. Production is measured by `.github/workflows/pagespeed-monitor.yml`; the DebugBear history up to 27.10.2026 is in
`docs/performance/debugbear-2026-10-27/`.
The route smoke suite also decodes every page image, rejects failed image requests, and confirms
that pages with responsive media actually select a generated `/media-responsive/` variant.

Requires Node.js `>=22.13.0` (see `engines` in `package.json`).

## Project structure

```
app/
  <route>/page.tsx        Next.js App Router pages (9 public routes + /logo-variants, an internal
                           noindex design-review page — see app/robots.ts)
  api/leads/route.ts       Lead-capture API route (POST → Cloudflare D1)
  components/              Shared UI: SiteChrome (header/footer), ProjectInquiryForm,
                            InquirySection, DirectionDetail (shared template for the 5 direction
                            pages), DirectionHeroVideo, MobileMenu, AnalyticsConsent
  data/                    Typed content: company info, the 5 directions, navigation routes,
                            per-direction page content, contact-method options
  lib/                     seo.ts (metadata helpers), attribution.ts (UTM/click-ID capture)
  hooks/                   useDeferredMedia — lazy-loads hero video respecting
                            prefers-reduced-motion and Save-Data
  types/                   Shared TypeScript types for direction-page content
  globals.css               Design tokens + all component styles (no CSS-in-JS)
migrations/                D1 schema (plain SQL, applied manually — see Deployment below)
public/                    Static assets: images, video, icons, brand marks
docs/                      Prior audit notes (e.g. Google indexing/analytics check)
proxy.ts                   Next.js 16 "proxy" (middleware): www→apex redirect, security headers
next.config.ts              CSP/security headers for page routes, dev/build config
vite.config.ts               vinext + Cloudflare Workers plugin wiring
```

## Runtime bindings

The lead-capture endpoint (`app/api/leads/route.ts`) expects these Cloudflare Worker bindings to
exist in production. **Names only** — see the Lead & Conversion Architecture spec for schema and
rationale; actual values are never committed to this repo.

| Binding | Type | Purpose |
|---|---|---|
| `DB` | D1 database | `leads`, `lead_submit_log`, `lead_notify_failures` tables |
| `IP_HASH_SALT` | Secret | Salts the rate-limit IP hash — the raw IP is never stored |
| `TURNSTILE_SECRET` | Secret | Verifies the form challenge on the server. A missing secret causes HTTP 500. |
| `TELEGRAM_BOT_TOKEN` | Secret | Sends new-lead notifications |
| `TELEGRAM_CHAT_ID` | Secret | Where those notifications are sent |

For the read-only D1 inbox, missing Telegram alerts and consent-aware GA4 checks, see the
[lead reconciliation guide](docs/operations/lead-reconciliation.md).

## Deployment

**Production deployment is currently managed externally**, not from a `wrangler deploy` run out of
this checkout — there is no `wrangler.jsonc` in this repo, and Worker bindings are attached directly
via the Cloudflare Dashboard rather than declared in version control. Don't assume a `wrangler`
command works here without first confirming how the live deployment pipeline actually resolves
bindings.

Use [the Worker recovery checklist](docs/operations/lead-recovery.md) for local, preview and
production settings, D1 verification and post-rollback checks. The authoritative SQL lives in
[`migrations/`](migrations/). Do not apply the duplicate initial schema in `drizzle/` as a second migration.
