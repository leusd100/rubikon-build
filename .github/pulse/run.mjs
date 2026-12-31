import { createHash } from "node:crypto";
import {
  resourceFile,
  resourceGroups,
  mediaDelay,
  mediaVerdict,
  resourceLimit,
  resourceStats,
  resourceTypes,
} from "./public/resource.js";
import defaults from "./budgets.json" with { type: "json" };
import { planRoutes, planWithHistory, baseHistory } from "./impact-plan.mjs";
import {
  appendFileSync,
  writeFileSync,
  lstatSync,
  readFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { plan } from "./series.js";
import { worker } from "./measure.js";
import {
  formatPR,
  analyzePR,
  fields,
  routeName,
  validateReport,
} from "./public/pr-report.js";

// Resource paths live only for the duration of this comparison.
function summarizeResources(trace) {
  if (
    !trace?.blockingSupport ||
    trace.omitted !== 0 ||
    !Array.isArray(trace.resources)
  )
    return null;
  const bytes = { jsBytes: 0, cssBytes: 0, imageBytes: 0 };
  const blockers = new Map();
  for (const r of trace.resources) {
    if (
      !Number.isFinite(r.bytes) ||
      r.bytes < 0 ||
      typeof r.path !== "string" ||
      r.path.length >= 350
    )
      return null;
    if (r.kind === "JS") bytes.jsBytes += r.bytes;
    if (r.kind === "CSS") bytes.cssBytes += r.bytes;
    if (r.kind === "Зображення") bytes.imageBytes += r.bytes;
    if (r.blocking) blockers.set(r.path, r.kind);
  }
  return { bytes, blockers };
}
function assetSeries({ base, head }, count, sites, entry, device) {
  if (
    base.length !== count ||
    head.length !== count ||
    [...base, ...head].some((s) => !s)
  )
    return null;
  const known = new Set(base.flatMap((s) => [...s.blockers.keys()]));
  const additions = head.map((s) =>
    [...s.blockers.keys()].filter((path) => !known.has(path)),
  );
  const stable = additions[0].filter((path) =>
    additions.every((paths) => paths.includes(path)),
  );
  const matches = sites?.filter(
    (t) =>
      stable.includes(t.path) &&
      head.every((s) => s.blockers.get(t.path) === t.kind),
  );
  if (entry && matches?.length) {
    entry.matches ??= [];
    for (const { kind, line } of matches
      .filter(
        (m, i) =>
          matches.findIndex((t) => t.kind === m.kind && t.line === m.line) ===
          i,
      )
      .slice(0, 3))
      entry.matches.push({ device, kind, line });
  }
  return {
    base: base.map((s) => s.bytes),
    head: head.map((s) => s.bytes),
    newBlockers: stable.length,
    variableBlockers: additions.some((paths) => paths.length !== stable.length),
  };
}
// Match build artifacts locally. Never persist their contents or digests.
export function buildDigests(root = ".") {
  const cache = new Map();
  let remaining = 64 * 1024 * 1024;
  return (side, path) => {
    if (
      !["base", "head"].includes(side) ||
      !/^\/_next\/static\/chunks\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.m?js$/.test(
        path,
      )
    )
      return null;
    const key = side + path;
    if (cache.has(key)) return cache.get(key);
    let file = root;
    cache.set(key, null);
    try {
      for (const part of [side, ".next", ...path.slice(7).split("/")]) {
        file += "/" + part;
        if (lstatSync(file).isSymbolicLink()) return null;
      }
      const stat = lstatSync(file);
      if (
        !stat.isFile() ||
        !stat.size ||
        stat.size > Math.min(remaining, 8 * 1024 * 1024)
      )
        return null;
      remaining -= stat.size;
      const digest = createHash("sha256")
        .update(readFileSync(file))
        .digest("hex");
      cache.set(key, digest);
      return digest;
    } catch {
      return null;
    }
  };
}
function matchScripts(groups, count, digest) {
  const matches = new Map();
  for (const [key, item] of groups) {
    if (item.type !== "Script" || item.states) continue;
    const path = key.slice(7);
    for (const [side, offset] of [
      ["base", 0],
      ["head", count],
    ]) {
      if (!item.cells.slice(offset, offset + count).some(Boolean)) continue;
      const hash = digest(side, path);
      if (!hash) continue;
      item.compared = true;
      if (!matches.has(hash)) matches.set(hash, { base: [], head: [] });
      matches.get(hash)[side].push(key);
    }
  }
  for (const { base, head } of matches.values()) {
    if (base.length !== 1 || head.length !== 1 || base[0] === head[0]) continue;
    const before = groups.get(base[0]),
      after = groups.get(head[0]);
    if (
      !before ||
      !after ||
      before.cells.slice(count).some(Boolean) ||
      after.cells.slice(0, count).some(Boolean)
    )
      continue;
    if (
      !before.cells.slice(0, count).every(Boolean) ||
      !after.cells.slice(count).every(Boolean)
    )
      continue;
    after.beforeId = before.id;
    if (before.file) after.beforeFile = before.file;
    after.cells = before.cells.slice(0, count).concat(after.cells.slice(count));
    groups.delete(base[0]);
  }
}
// Only the runner sees pathnames. Query strings and fragments never enter the key.
function resourceSeries(series, count, names, digest) {
  if (series.length !== count * 2 || series.some((s) => !s)) return null;
  const groups = new Map();
  for (const [index, requests] of series.entries()) {
    for (const r of requests) {
      const type = resourceTypes.includes(r.type) ? r.type : "Other";
      const path = r.path.split(/[?#]/)[0];
      const key = type + " " + path;
      if (!groups.has(key)) {
        const file = path.split("/").pop();
        groups.set(key, {
          type,
          id: createHash("sha256").update(key).digest("hex").slice(0, 16),
          ...(names && resourceFile.test(file) ? { file } : {}),
          cells: Array(count * 2).fill(null),
        });
      }
      const item = groups.get(key);
      if (r.state) {
        item.states ??= Array(count * 2).fill(null);
        const prev = item.states[index];
        item.states[index] = prev && prev !== r.state ? "mixed" : r.state;
        continue;
      }
      const cell = (item.cells[index] ??= [0, 0, 0]);
      cell[0] += r.bytes;
      cell[1] = Math.max(cell[1], r.ms);
      cell[2]++;
    }
  }
  if (digest) matchScripts(groups, count, digest);
  return [...groups.values()]
    .filter((item) => item.cells.some(Boolean))
    .map((item) => {
      const a = resourceStats(item.cells.slice(0, count)),
        b = resourceStats(item.cells.slice(count));
      return {
        item,
        rank: Math.max(a.spread, b.spread, Math.abs(a.mid - b.mid)),
        time: a.hits && b.hits ? Math.abs(a.ms - b.ms) : 0,
        size: Math.max(a.mid, b.mid),
      };
    })
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        Math.floor(b.time / 100) - Math.floor(a.time / 100) ||
        b.size - a.size ||
        a.item.id.localeCompare(b.item.id),
    )
    .slice(0, resourceLimit)
    .map((x) => x.item);
}
export async function measurePR(
  meta,
  paths,
  engine,
  execute = worker,
  sites,
  names = false,
  digest,
  verifyMedia = false,
) {
  if (
    !paths.length ||
    paths.length > 10 ||
    paths.some((path) => !routeName.test(path) || path.length > 200)
  )
    throw Error("Invalid Pulse routes");
  const report = {
    ...meta,
    ...(meta.impactPlan
      ? { impactPlan: structuredClone(meta.impactPlan) }
      : {}),
    schema: 1,
    policy: meta.policy ?? defaults,
    routes: paths.map((path) => ({
      path,
      base: { mobile: [], desktop: [] },
      head: { mobile: [], desktop: [] },
    })),
  };
  const network = paths.map(() => ({
    mobile: { base: [], head: [] },
    desktop: { base: [], head: [] },
  }));
  const traces = paths.map(() => ({
    mobile: { base: [], head: [] },
    desktop: { base: [], head: [] },
  }));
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
          transfers: true,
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
          network[i][device][side].push(
            valid && !m.blocked && !m.errors && Array.isArray(m.completed)
              ? m.completed.concat(m.unfinished ?? [])
              : null,
          );
          traces[i][device][side].push(
            valid ? summarizeResources(m.trace) : null,
          );
          report.routes[i][side][device].push(
            valid
              ? Object.fromEntries(fields.map((k) => [k, m[k]]))
              : { error: true },
          );
        },
      );
    }
  }
  report.routes.forEach((row, i) => {
    const entry = report.impactPlan?.entries.find((e) => e.path === row.path);
    for (const device of ["mobile", "desktop"]) {
      const { base, head } = network[i][device];
      const items = resourceSeries(
        [...base, ...head],
        meta.count,
        names,
        digest,
      );
      if (items?.length) (row.resources ??= {})[device] = items;
    }
    if (entry) delete entry.matches;
    row.assets = Object.fromEntries(
      ["mobile", "desktop"].map((device) => [
        device,
        assetSeries(
          traces[i][device],
          meta.count,
          sites?.get(row.path),
          entry,
          device,
        ),
      ]),
    );
  });
  if (verifyMedia) {
    validateReport(report);
    const candidates = [];
    for (const group of resourceGroups(report)) {
      const index = paths.indexOf(group.path);
      const requests = network[index][group.device].head.flat();
      for (const row of group.rows) {
        if (row.type !== "Media" || !row.explains) continue;
        const targets = new Set(
          requests
            .filter((r) => r.type === "Media")
            .map((r) => r.path.split(/[?#]/)[0])
            .filter(
              (path) =>
                /\.(mp4|webm)$/i.test(path) &&
                createHash("sha256")
                  .update("Media " + path)
                  .digest("hex")
                  .slice(0, 16) === row.id,
            ),
        );
        if (targets.size !== 1) continue;
        const item = report.routes[index].resources[group.device].find(
          (r) => r.id === row.id,
        );
        candidates.push({
          item,
          path: group.path,
          device: group.device,
          target: [...targets][0],
          spread: Math.max(row.base.spread, row.head.spread),
        });
      }
    }
    for (const c of candidates
      .sort((a, b) => b.spread - a.spread)
      .slice(0, 2)) {
      try {
        c.item.experiment = await experiment(
          report,
          c,
          { kind: "Media", path: c.target },
          engine,
          execute,
        );
      } catch {
        c.item.experiment = { reason: "incomplete" };
      }
    }
  }
  return validateReport(report);
}
// Compare fresh head-only contexts. The target URL and screenshots never leave this function.
async function experiment(report, cause, site, engine, execute) {
  const media = site.kind === "Media";
  const control = [],
    empty = [];
  const config = plan(1);
  config.profiles = config.profiles.filter(([d]) => d === cause.device);
  let reference;
  for (let i = 0; i < 3; i++) {
    for (const omit of i % 2 ? [true, false] : [false, true]) {
      let m,
        version,
        count = 0;
      await execute(
        {
          urls: ["http://127.0.0.1:4174" + cause.path],
          ip4: "127.0.0.1",
          docker: true,
          engine,
          plan: config,
          probe: media
            ? { ...site, deferMs: omit ? mediaDelay : 0 }
            : { ...site, empty: omit },
        },
        (event) => {
          if (event.version) version = event.version;
          else if (event.device === cause.device) {
            m = event.metrics;
            count++;
          }
        },
      );
      if (
        version !== report.chromium ||
        count !== 1 ||
        !m?.probe ||
        m.error ||
        m.errors !== 0 ||
        m.blocked !== 0 ||
        !Number.isSafeInteger(m.lcp) ||
        m.lcp <= 0 ||
        m.lcp > 120000 ||
        !m.trace?.selector ||
        m.trace.omitted !== 0
      )
        return { reason: "incomplete" };
      const p = m.probe;
      if (media) {
        if (
          !p.hits ||
          p.released !== p.hits ||
          !p.mediaResponses ||
          !p.targetURL ||
          new URL(p.targetURL).origin !== "http://127.0.0.1:4174" ||
          new URL(p.targetURL).pathname !== site.path
        )
          return { reason: "target" };
        if (
          !Number.isFinite(m.cls) ||
          m.cls < 0 ||
          typeof p.text !== "string" ||
          !Buffer.isBuffer(p.screen) ||
          !p.screen.length
        )
          return { reason: "incomplete" };
      } else {
        const resources = m.trace.resources.filter((r) => r.path === site.path);
        if (
          p.hits !== 1 ||
          !p.targetURL ||
          resources.length !== 1 ||
          resources[0].kind !== site.kind ||
          (!omit && !resources[0].blocking)
        )
          return { reason: "target" };
      }
      reference ??= m;
      if (reference.probe.targetURL !== p.targetURL)
        return { reason: "target" };
      if (
        reference.trace.selector !== m.trace.selector ||
        reference.probe.text !== p.text ||
        !reference.probe.screen.equals(p.screen)
      )
        return { reason: "content" };
      (omit ? empty : control).push(m.lcp);
    }
  }
  return media
    ? { control, delayed: empty, delay: mediaDelay }
    : { control, empty };
}

export async function verifyCauses(report, sites, engine, execute = worker) {
  const candidates = analyzePR(report).causes.filter(
    (c) => c.line && c.keys.includes("lcp"),
  );
  for (const cause of candidates.slice(0, 2)) {
    const entry = report.impactPlan.entries.find((e) => e.path === cause.path);
    const same = (t) => t.kind === cause.kind && t.line === cause.line;
    const match = entry.matches.find(
      (m) => same(m) && m.device === cause.device,
    );
    const found = sites.get(cause.path)?.filter(same);
    try {
      match.trial =
        found?.length === 1
          ? await experiment(report, cause, found[0], engine, execute)
          : { reason: "target" };
    } catch {
      match.trial = { reason: "incomplete" };
    }
  }
  return validateReport(report);
}

// Rotate all four head-only variants through the same intercepted document path.
export async function simulateFixes(report, sites, engine, execute = worker) {
  const candidates = analyzePR(report).causes.filter(
    (c) => c.kind === "JS" && c.trial?.status === "faster",
  );
  for (const c of candidates.slice(0, 2)) {
    const entry = report.impactPlan.entries.find((e) => e.path === c.path);
    const same = (t) => t.kind === c.kind && t.line === c.line;
    const match = entry.matches.find((m) => same(m) && m.device === c.device);
    const targets = sites.get(c.path)?.filter(same);
    if (targets?.length !== 1) continue;
    const site = targets[0],
      config = plan(1);
    config.profiles = config.profiles.filter(([d]) => d === c.device);
    const series = { control: [], defer: [], async: [], paint: [] };
    let reference;
    async function collect(strategy) {
      let version,
        m,
        count = 0;
      await execute(
        {
          urls: ["http://127.0.0.1:4174" + c.path],
          ip4: "127.0.0.1",
          docker: true,
          engine,
          plan: config,
          probe: { ...site, strategy },
        },
        (event) => {
          if (event.version) version = event.version;
          else if (event.device === c.device) {
            m = event.metrics;
            count++;
          }
        },
      );
      if (
        version !== report.chromium ||
        count !== 1 ||
        !m?.probe ||
        m.error ||
        m.errors !== 0 ||
        m.blocked !== 0 ||
        !Number.isSafeInteger(m.lcp) ||
        m.lcp <= 0 ||
        m.lcp > 120000 ||
        !m.trace?.selector ||
        m.trace.omitted !== 0
      )
        return "incomplete";
      const p = m.probe,
        resources = m.trace.resources.filter((r) => r.path === site.path);
      if (
        p.hits !== 1 ||
        !p.targetURL ||
        !p.loaded ||
        resources.length !== 1 ||
        resources[0].kind !== "JS" ||
        resources[0].blocking !== (strategy === "control") ||
        (strategy === "paint" && !(resources[0].start >= m.fcp && m.fcp > 0))
      )
        return "target";
      reference ??= m;
      if (reference.probe.targetURL !== p.targetURL) return "target";
      if (
        reference.trace.selector !== m.trace.selector ||
        reference.probe.text !== p.text ||
        !reference.probe.screen.equals(p.screen) ||
        m.cls > reference.cls + 0.02
      )
        return "content";
      series[strategy].push(m.lcp);
    }
    for (const order of [
      ["control", "defer", "async", "paint"],
      ["paint", "async", "defer", "control"],
      ["async", "control", "paint", "defer"],
    ]) {
      for (const key of order) {
        if (!Array.isArray(series[key])) continue;
        try {
          const reason = await collect(key);
          if (reason) series[key] = reason;
        } catch {
          series[key] = "incomplete";
        }
        if (!Array.isArray(series.control)) break;
      }
      if (!Array.isArray(series.control)) break;
    }
    match.simulation = Array.isArray(series.control)
      ? series
      : { reason: series.control };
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
  const sites = new Map();
  const graph = planRoutes({
    sites,
    routes: JSON.parse(env.PULSE_ROUTES),
    mode: env.PULSE_IMPACT_MODE,
    visual: env.PULSE_VISUAL_ROUTE,
    base: { cwd: "base", ref: env.BASE_SHA },
    head: { cwd: "head", ref: env.HEAD_SHA },
  });
  const impactPlan = planWithHistory(
    graph,
    env.GITHUB_REPOSITORY,
    baseHistory("base", env.BASE_SHA),
    env.PULSE_CI_HISTORY,
  );
  if (impactPlan.mode !== graph.mode)
    console.log(
      "Pulse · неповна історія, перевіряємо всі налаштовані маршрути",
    );
  console.log(
    "Pulse · порядок перевірки",
    impactPlan.entries
      .filter((e) => e.selected)
      .map((e) => e.path + " (" + e.reason + ", PR: " + (e.prior ?? 0) + ")")
      .join(" → "),
  );
  const report = await measurePR(
    {
      repo: env.GITHUB_REPOSITORY,
      pr: Number(env.PR_NUMBER),
      base: env.BASE_SHA,
      head: env.HEAD_SHA,
      run: Number(env.GITHUB_RUN_ID),
      attempt: Number(env.GITHUB_RUN_ATTEMPT),
      count: 3,
      impactPlan,
    },
    impactPlan.entries.filter((e) => e.selected).map((e) => e.path),
    await import("@playwright/test"),
    worker,
    sites,
    env.PULSE_RESOURCE_NAMES === "true",
    buildDigests(),
    env.PULSE_VERIFY_MEDIA === "true",
  );
  // Replay the two desktop hypotheses from #397 even if today's byte spread is stable.
  // Keep forced trials separate from the automatically selected resources and CI gate.
  if (env.PULSE_CHECK === "resource-pilot") {
    const engine = await import("@playwright/test");
    for (const [path, target] of [
      ["/", "/media/about/blueprint-v4.mp4"],
      ["/pro-nas", "/media/about/about-floor-plan-8725798-v3.mp4"],
    ]) {
      const id = createHash("sha256")
        .update("Media " + target)
        .digest("hex")
        .slice(0, 16);
      const route = report.routes.find((r) => r.path === path);
      if (!route) continue;
      let trial = route.resources?.desktop?.find(
        (r) => r.id === id,
      )?.experiment;
      const source = trial ? "automatic" : "replay";
      if (!trial) {
        try {
          trial = await experiment(
            report,
            { path, device: "desktop" },
            { kind: "Media", path: target },
            engine,
            worker,
          );
        } catch {
          trial = { reason: "incomplete" };
        }
      }
      const line =
        "Desktop · " + path + " · " + source + " · " + mediaVerdict(trial);
      console.log(line);
      appendFileSync(env.GITHUB_STEP_SUMMARY, line + "\n\n");
    }
  }
  if (env.PULSE_VERIFY_CAUSES === "true")
    await verifyCauses(report, sites, await import("@playwright/test"));
  if (env.PULSE_SIMULATE_FIXES === "true")
    await simulateFixes(report, sites, await import("@playwright/test"));
  writeFileSync("pulse.json", JSON.stringify(report));
  if (!env.PULSE_VISUAL_ROUTE)
    appendFileSync(env.GITHUB_STEP_SUMMARY, formatPR(report));
  if (env.GITHUB_OUTPUT)
    appendFileSync(
      env.GITHUB_OUTPUT,
      "pulse_block=" + analyzePR(report).gate.failCI + "\n",
    );
}
