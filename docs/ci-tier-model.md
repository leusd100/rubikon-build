# RUBIKON BUILD tiered CI

## Workflow graph

Before:

```text
Pull request
├─ Quality: lint → unit → build → 487 browser tests
├─ Visual: focused visual suites
├─ SonarQube
└─ CodeQL
```

After:

```text
Pull request (opened, synchronize, reopened, ready for review, labeled, unlabeled)
├─ Classify changed areas + visual mode ─┬─ planner regression (conditional, 2 shards)
│                                        ├─ inquiry regression (conditional)
│                                        ├─ leads API regression (conditional)
│                                        ├─ configurator regression (conditional, 2 shards)
│                                        ├─ hero playback regression (conditional, every visual mode)
│                                        └─ visual regression (conditional; deferred for a design/* prototype)
├─ Fast Gate: lint → typecheck → unit → build → critical E2E → service pages (conditional)
└─ PR Gate: stable aggregate result for branch protection

Push to main / workflow_dispatch
└─ build → full E2E (8 shards) + all visual (2 shards) → merged report

Nightly / workflow_dispatch
└─ lint + typecheck + coverage + build
   ├─ full E2E (8 shards, including accessibility interaction suites)
   ├─ site-wide visual (2 shards)
   └─ Lighthouse: home + standard + grain (parallel)
```

The full E2E selection already includes the four desktop tests in `configurator-fullscreen-accessibility.spec.ts`
and `configurator-palette-accessibility.spec.ts`; Nightly does not run a duplicate accessibility job. Its report job
checks the build result before downloading or merging browser reports, and the final aggregate requires build, E2E,
visual and Lighthouse success. Failed Lighthouse profiles retain hidden files from `.lighthouseci/` as diagnostics.

Every night, green or red, adds one line to the `nightly-history` artifact: the job results, the test counts, the tests
that failed or passed only on retry, and each Lighthouse profile's medians with every run's LCP
(`scripts/ci/nightly-history.mjs`). The `history` job carries the file from the previous night's artifact, so it outlives
GitHub's 90-day limit as long as one night runs within those 90 days, and it needs no write access to the repository. The
run's Step Summary shows the last 14 nights. To read all of it: `gh run download <run> -n nightly-history`. Reporting only:
the job never changes the night's verdict, and a run dispatched on a branch keeps a history of that branch.

Main Regression and Nightly share `scripts/ci/run-e2e-shard.sh` for desktop and mobile Chromium. The first
shard used to reach the 12-minute suite limit while the last finished in about three minutes. The script assigns
a smaller share of tests to the slower groups. The 15-minute job limit leaves time for setup and report upload.
Visual and PR runs keep their own splits.

Playwright 1.62.1 reads `PWTEST_SHARD_WEIGHTS` internally. After a Playwright upgrade or a large suite change,
compare the eight lists with the full inventory from the repository root in Bash. Check that the first slice
still gets about 7% of tests. Equal counts would suggest the option has stopped working. Use actual job timings
from several full runs to adjust the weights.

```bash
(
  set -euo pipefail
  tmp=$(mktemp -d)
  trap 'rm -f "$tmp"/{full,shards,part} && rmdir "$tmp"' EXIT
  pnpm test:e2e --list --reporter=list | grep '^  \[' | sort > "$tmp/full"
  for i in {1..8}; do
    bash scripts/ci/run-e2e-shard.sh "$i" --list --reporter=list | grep '^  \[' > "$tmp/part"
    echo "Shard $i $(wc -l < "$tmp/part")"
    cat "$tmp/part" >> "$tmp/shards"
  done
  sort "$tmp/shards" | diff -u "$tmp/full" -
)
```

`--shard` splits the listed tests by count, and a test that skips itself at run time is listed too. A spec that skips
every test on one project at file level (a top-level `test.skip`, or a skip as the first statement of a top-level
`beforeEach`) is therefore also in that project's `testIgnore` in `playwright.config.ts`, its in-file skip kept as the
reason, so those tests take no place in the Main Regression and Nightly shards; `tests/unit/e2e-project-ignore.test.ts`
holds the list to exactly the specs with one of these two forms. A skip per describe or per test stays a skip: ignoring
that file would also hide a test added outside it.

SonarQube and GitHub-managed CodeQL continue to report on pull requests but are not part of the
single aggregate merge gate.

## Auditable changed-area rules

The rules live in `scripts/ci/classify-changes.mjs` and use only exact paths and prefixes from the
pull-request diff.

| Area | Representative paths | Focused coverage |
| --- | --- | --- |
| Planner | `app/components/grain-planner/`, `app/components/planner/`, `app/lib/planner/`, `app/zernoskhovyshcha/` | Grain page, planner, mobile, stabilization, handoff and planner visual suites |
| Service pages | `app/polityka-konfidentsiinosti/`, `app/not-found.tsx`, global CSS, root layout, `service-pages.spec.ts` | Fast Gate runs the privacy and 404 layout tests on desktop and mobile Chromium |
| Inquiry | `ProjectInquiryForm`, `ConversationSection`, conversation data/CSS, `app/components/inquiry/`, `app/lib/inquiry/`, conversion Phase 2 test, `conversation-tablet.spec.ts` | Tablet conversation layouts, form, consent, GA endpoint checks, both attachment handoff suites and conversion Phase 2 (including centered contact rows at 320–1440 px) |
| Leads API | `app/api/leads/`, `drizzle/`, `migrations/`, leads route unit test | Full unit gate plus mocked browser lead submission; when Inquiry is also selected, its identical desktop form suite owns the browser execution and the standalone Leads job is skipped with an explanation in the PR Gate summary |
| Configurator | `app/components/configurator/`, `app/lib/configurator/`, configurator preview, `/angary` composition and tests | Configurator, 3D, build-up, accessibility, handoff and polish suites in two shards |
| Brand visual | `public/brand/`, `SiteChrome`, favicon and brand snapshots | Brand visual suite |
| Shared/global visual | any CSS, root layout/page, top-level shared components, nested HOME v2 and direction components, HOME proof tests, theme implementation/tests, app data and shared media | Complete visual suites (deferred for a design/* prototype) plus hero playback, theme behavior (three runs without retries) and node assembly ordering on desktop/mobile (every mode) |
| CI infrastructure | workflows, local actions, CI scripts, package/lock/config files, Worker/Vite/CSP, shared hooks, consent/attribution | All focused areas, ensuring changes to the test system test the system itself |

## Required context

After this workflow has merged and produced its first status on `main`, configure the repository
ruleset with exactly one required status context:

```text
PR Gate
```

Do not require conditional job names: skipped areas intentionally do not create a blocking result.

A selected visual job with no suites fails closed. Classifier regression tests cover global-impact
paths and standalone CSS so the aggregate gate cannot turn green without the intended checks.

## Design iteration and visual freeze

Prototype fast → the owner approves the look on the preview → freeze → test hard. Screenshot baselines are maintained
at the freeze, not after every design experiment.

| Visual mode | Pull request | Changed-area visual regression | Everything else |
| --- | --- | --- | --- |
| prototype | `design/*` branch without the `visual-freeze` label | deferred: the job is skipped and the classifier prints a notice | blocking, as selected by the paths |
| freeze | `design/*` branch with `visual-freeze` | selected by the paths and blocking; PR Gate requires it | blocking, as selected by the paths |
| standard | any other branch (`fix/*`, `feat/*`, `ci/*`, …) | selected by the paths and blocking — unchanged | blocking, as selected by the paths |

The mode is computed in `scripts/ci/classify-changes.mjs` (`visualMode`, `withVisualMode`) from the branch name and the
labels, which reach it through the environment; `labeled` / `unlabeled` re-run the gate, so adding or removing the label
takes effect at once. The label must exist in the repository (Issues → Labels).

**Blocking in every mode:** Fast Gate (lint, explicit typecheck, unit tests — including the Delivery Model / P01 truth and
provenance tests — production build, critical desktop/mobile routes with the mocked lead submit); the planner, inquiry,
leads API and configurator suites when their paths change; hero playback, theme behavior and HOME node assembly ordering (behaviour, not pixels) when shared visuals or nested HOME components change.

**Only at freeze for a `design/*` pull request:** the changed-area screenshot suites (`visual.spec.ts` at 1440 / 768 / 375,
brand, configurator and planner visuals as the paths select them). After merge, the push-to-main run (full E2E + every
visual suite) and the nightly site-wide visual run stay as the backstop.

Merge a `design/*` pull request only once it is frozen and PR Gate is green. At the freeze:

1. the owner has approved the look on the preview (390 and 1440, Light and Dark where the page supports both);
2. add `visual-freeze`; review every diff in the `changed-area-visual-diff` artifact;
3. refresh only the reviewed baselines — Linux baselines come from that artifact for the same head;
4. verify reduced motion where motion changed and run the accessibility checks for the changed pages;
5. merge when every selected suite and PR Gate are green.

### Baselines are contracts

Visual baselines are contracts for approved UI, not design exploration artifacts. A baseline update is legitimate only
when the visual change is intentional, it has been reviewed, the design is entering its freeze (or a standard pull
request makes an intentional, reviewed change), and the new screenshot represents the desired UI. Never refresh snapshots
blindly to make CI pass.

### Screenshots record the default state

`expectStableScreenshot` (`tests/e2e/visual.spec.ts`) parks the pointer at the page's edge before every screenshot:
`preparePage`'s last click would otherwise leave it over a card or link, and the shot would depend on where it landed. A
hover or focus screenshot must request that state explicitly. Two baselines were recorded before this rule with the
pointer on a card — `homepage-directions` and `directions-hub` — and keep `legacyPointer: true` until they are refreshed
at their next freeze.

### Sonar and coverage

SonarCloud keeps reporting on every pull request (outside the single PR Gate context, as before). Coverage is measured on
logic only — `vitest.config.ts` includes `app/**/*.ts` and `sonar.coverage.exclusions` mirrors it, excluding `.tsx`
components and CSS — so prototype CSS/SVG work needs no tests written for a number, while projections, mappings, business
rules and interactive behaviour keep theirs.


## Flaky-test policy

Playwright fails CI when a test passes only after a retry (`failOnFlakyTests` in `playwright.config.ts`). The two retries
remain available to collect evidence; they do not turn an unstable test into a green gate. Normal local runs keep their
existing zero-retry behavior. Fix readiness waits against the observed state; do not replace baselines or disable
assertions to hide a retry-only pass.

## Local runs in Docker

On Apple silicon the Playwright image (`mcr.microsoft.com/playwright`) runs as linux/arm64, and there Playwright's
Chromium is its own build with no H.264 decoder at all — the headless shell and the full browser alike. On x64 Linux,
macOS and Windows it is Chrome for Testing, which has H.264. In the arm64 image every hero clip fails to load
(`DEMUXER_ERROR_NO_SUPPORTED_STREAMS`) and the poster stays, so `hero-video.spec.ts` and any test that waits for a
clip to play fail for a reason the site does not have. Run media and hero tests in native Chrome (`channel: 'chrome'`)
or in the image with `--platform linux/amd64`; the latter has the codec, but Rosetta emulation adds timing failures
(`docs/handoffs/2026-10-26-main-red-after-252.md`), so hero playback is judged by CI (ubuntu x64) or native Chrome.
Firefox and WebKit in the arm64 image do decode H.264.
