#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${1:-} =~ ^[1-8]$ ]]; then
  echo 'Usage: run-e2e-shard.sh <1-8> [Playwright options]' >&2
  exit 2
fi
shard=$1
shift

# Full desktop + mobile runs only. Equal test counts overloaded shard 1 (12 min)
# while shard 8 took ~3 min. Weights follow Nightly timings on 10, 13 and 14 Dec 2026.
# Playwright 1.62.1 reads this internal option. After upgrades, compare the eight
# --list outputs with the full suite and check that shard 1 still gets ~7%.
export PWTEST_SHARD_WEIGHTS=7:10:9:10:16:17:10:21
# Leave three minutes of the 15-minute job for setup and uploading the blob report.
exec pnpm exec playwright test --project=desktop-chromium --project=mobile-chromium \
  --shard="$shard/8" --global-timeout=720000 "$@"
