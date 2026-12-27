import { appendFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { plan } from "./series.js";
import { worker } from "./measure.js";
import {
  formatPR,
  fields,
  routeName,
  validateReport,
} from "./public/pr-report.js";

export async function measurePR(meta, paths, engine, execute = worker) {
  if (
    !paths.length ||
    paths.length > 10 ||
    paths.some((path) => !routeName.test(path) || path.length > 200)
  )
    throw Error("Invalid Pulse routes");
  const report = {
    ...meta,
    schema: 1,
    routes: paths.map((path) => ({
      path,
      base: { mobile: [], desktop: [] },
      head: { mobile: [], desktop: [] },
    })),
  };
  // Each side gets its own browser contexts. Alternate which build goes first.
  for (let round = 0; round < meta.count; round++) {
    for (const side of round % 2 ? ["head", "base"] : ["base", "head"]) {
      const origin =
        side === "base" ? "http://127.0.0.1:4173" : "http://127.0.0.1:4174";
      await execute(
        {
          urls: paths.map((p) => origin + p),
          docker: true,
          ip4: "127.0.0.1",
          plan: plan(1),
          engine,
        },
        ({ version, i, device, metrics: m }) => {
          if (version) {
            if (report.chromium && report.chromium !== version)
              throw Error("Browser changed");
            report.chromium = version;
            return;
          }
          const valid =
            !m.error &&
            m.lcp > 0 &&
            fields.every((k) => Number.isFinite(m[k]) && m[k] >= 0);
          report.routes[i][side][device].push(
            valid
              ? Object.fromEntries(fields.map((k) => [k, m[k]]))
              : { error: true },
          );
        },
      );
    }
  }
  return validateReport(report);
}
export async function main() {
  const env = process.env;
  for (const [cwd, expected] of [
    ["base", env.BASE_SHA],
    ["head", env.HEAD_SHA],
  ]) {
    if (
      execFileSync("git", ["rev-parse", "HEAD"], {
        cwd,
        encoding: "utf8",
      }).trim() !== expected
    )
      throw Error("Unexpected checkout SHA");
  }
  const report = await measurePR(
    {
      repo: env.GITHUB_REPOSITORY,
      pr: Number(env.PR_NUMBER),
      base: env.BASE_SHA,
      head: env.HEAD_SHA,
      run: Number(env.GITHUB_RUN_ID),
      attempt: Number(env.GITHUB_RUN_ATTEMPT),
      count: 3,
    },
    JSON.parse(env.PULSE_ROUTES),
    await import("@playwright/test"),
  );
  writeFileSync("pulse.json", JSON.stringify(report));
  appendFileSync(env.GITHUB_STEP_SUMMARY, formatPR(report));
}
