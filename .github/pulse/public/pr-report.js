import { checkResources, resourceMarkdown } from "./resource.js";
import { visualMarkdown } from "../visual/evidence.js";
import {
  diagnose,
  causeText,
  checkedTrial,
  checkedSimulation,
} from "./causes.js";
import {
  checkedAssets,
  checkedPolicy,
  evaluateBudgets,
  budgetMarkdown,
} from "./budgets.js";
import { comparePages } from "./comparison.js";
export const sha = /^[0-9a-f]{40}$/;
export const repoName = /^[a-z\d](?:[a-z\d-]{0,38})\/[\w.-]{1,100}$/i;
export const routeName = /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*$/;
export const fields = [
  "lcp",
  "fcp",
  "ttfb",
  "cls",
  "bytes",
  "requests",
  "blocked",
  "errors",
];
const planReasons = {
  dependency: "Залежність від зміненого файлу",
  dynamic: "Динамічний або нерозпізнаний імпорт",
  unsupported: "Маршрут не зіставлено зі сторінкою",
  visual: "Обов’язкова візуальна перевірка",
  unmapped: "Не всі зміни вдалося зіставити",
  global: "Зміни поза підтримуваним графом",
  unchanged: "Дерева файлів однакові",
  unavailable: "Аналіз недоступний",
  history: "Повторні регресії без виявленого зв’язку в графі",
  unaffected: "Прямого чи транзитивного зв’язку не знайдено",
};
export function checkedPlan(report) {
  const p = report.impactPlan;
  if (p === undefined) return;
  const check = (x) => {
    if (!x) throw Error("Невірний план перевірки Pulse.");
  };
  check(
    p &&
      ["observe", "select"].includes(p.mode) &&
      Number.isSafeInteger(p.changedCount) &&
      p.changedCount >= 0 &&
      Array.isArray(p.entries) &&
      p.entries.length > 0 &&
      p.entries.length <= 10,
  );
  const paths = new Set(),
    measured = new Set(report.routes.map((r) => r.path));
  const entries = p.entries.map((e) => {
    check(
      e &&
        typeof e.path === "string" &&
        routeName.test(e.path) &&
        e.path.length <= 200 &&
        !paths.has(e.path) &&
        typeof e.reason === "string" &&
        Object.hasOwn(planReasons, e.reason),
    );
    paths.add(e.path);
    const { path, reason, selected } = e;
    check(
      selected === (p.mode === "observe" || reason !== "unaffected") &&
        selected === measured.has(path),
    );
    const prior = e.prior === undefined ? {} : { prior: e.prior };
    if (e.prior !== undefined)
      check(Number.isInteger(e.prior) && e.prior >= 1 && e.prior <= 60);
    if (reason === "history") check(e.prior >= 2);
    if (reason === "unaffected") check(!(e.prior >= 2));
    let matches;
    if (e.matches !== undefined) {
      check(
        reason === "dependency" &&
          e.revision === "head" &&
          p.changedCount > 0 &&
          Array.isArray(e.matches) &&
          e.matches.length > 0 &&
          e.matches.length <= 6,
      );
      const route = report.routes.find((r) => r.path === path);
      const seen = new Set();
      matches = e.matches.map((m) => {
        check(
          m &&
            ["mobile", "desktop"].includes(m.device) &&
            ["JS", "CSS"].includes(m.kind) &&
            Number.isSafeInteger(m.line) &&
            m.line > 0 &&
            m.line <= 2000001,
        );
        const id = [m.device, m.kind, m.line].join("|");
        check(!seen.has(id));
        seen.add(id);
        if (m.simulation !== undefined) check(m.kind === "JS");
        return {
          device: m.device,
          kind: m.kind,
          line: m.line,
          ...(m.simulation !== undefined
            ? { simulation: checkedSimulation(m.simulation) }
            : {}),
          ...(m.trial !== undefined ? { trial: checkedTrial(m.trial) } : {}),
        };
      });
      for (const device of ["mobile", "desktop"]) {
        const n = matches.filter((m) => m.device === device).length;
        check(n <= 3 && n <= (route?.assets?.[device]?.newBlockers ?? 0));
      }
    }
    if (!["dependency", "dynamic"].includes(reason))
      return { path, reason, selected, ...prior };
    check(
      ["base", "head"].includes(e.revision) &&
        Array.isArray(e.chain) &&
        e.chain.length > 0 &&
        e.chain.length <= 16 &&
        e.chain.every(
          (f) =>
            typeof f === "string" &&
            /^[a-zA-Z0-9_./@+-]{1,180}$/.test(f) &&
            !f.startsWith("/") &&
            !f.split("/").includes(".."),
        ),
    );
    return {
      path,
      reason,
      selected,
      ...prior,
      revision: e.revision,
      chain: [...e.chain],
      ...(matches ? { matches } : {}),
    };
  });
  check([...measured].every((path) => paths.has(path)));
  return { mode: p.mode, changedCount: p.changedCount, entries };
}
export function cleanRegressions(r, rows) {
  return rows.filter((m) => {
    if (m.status !== "bad") return false;
    const route = r.routes.find((t) => t.path === m.path);
    return ![...route.base[m.device], ...route.head[m.device]].some(
      (s) => s.error || s.errors || s.blocked,
    );
  });
}
export function missedRegressions(report, rows) {
  const candidates = new Set(
    checkedPlan(report)
      ?.entries.filter((e) => e.selected && e.reason === "unaffected")
      .map((e) => e.path),
  );
  return [
    ...new Set(
      rows
        .filter((r) => r.status === "bad" && candidates.has(r.path))
        .map((r) => r.path),
    ),
  ];
}
export function planText(report, rows) {
  const p = checkedPlan(report);
  if (!p) return null;
  const recommended = p.entries.filter((e) => e.reason !== "unaffected").length;
  const total = p.entries.length;
  const measured = report.routes.length;
  const summary =
    (p.mode === "observe" ? "Спостереження" : "Вибіркова перевірка") +
    " · рекомендовано " +
    recommended +
    " з " +
    total +
    " · виміряно " +
    measured +
    " з " +
    total;
  const lines = p.entries.map((e) => {
    const reason =
      planReasons[e.reason] +
      (e.prior ? " · попередніх PR із регресіями " + e.prior : "");
    const evidence = e.chain
      ? " · " +
        (e.revision === "head" ? "PR" : "База") +
        " · " +
        e.chain.join(" → ")
      : "";
    return { path: e.path, selected: e.selected, reason: reason + evidence };
  });
  const missed = missedRegressions(report, rows ?? analyzePR(report).rows);
  return {
    summary,
    lines,
    warning: missed.length
      ? "Вибіркова перевірка пропустила б погіршення на таких сторінках — " +
        missed.join(", ")
      : "",
  };
}

export function validateReport(report) {
  const fail = () => {
    throw Error("Невірний формат звіту Pulse.");
  };
  if (
    !report ||
    typeof report.repo !== "string" ||
    typeof report.base !== "string" ||
    typeof report.head !== "string" ||
    typeof report.chromium !== "string" ||
    report.schema !== 1 ||
    !repoName.test(report.repo) ||
    !sha.test(report.head) ||
    !sha.test(report.base) ||
    !Number.isSafeInteger(report.pr) ||
    report.pr < 1 ||
    !Number.isSafeInteger(report.run) ||
    report.run < 1 ||
    !Number.isSafeInteger(report.attempt) ||
    report.attempt < 1 ||
    ![3, 5].includes(report.count) ||
    !Array.isArray(report.routes) ||
    !report.routes.length ||
    report.routes.length > 10 ||
    !/^\d+(?:\.\d+){1,4}$/.test(report.chromium)
  )
    fail();
  let mediaTrials = 0;
  const seen = new Set();
  for (const row of report.routes) {
    if (
      typeof row?.path !== "string" ||
      !routeName.test(row.path) ||
      row.path.length > 200 ||
      seen.has(row.path)
    )
      fail();
    seen.add(row.path);
    if (row.assets !== undefined) checkedAssets(row.assets, report.count);
    for (const side of ["base", "head"])
      for (const device of ["mobile", "desktop"]) {
        const samples = row[side]?.[device];
        if (!Array.isArray(samples) || samples.length !== report.count) fail();
        for (const s of samples) {
          if (!s || Array.isArray(s) || typeof s !== "object") fail();
          if (s.error === true) continue;
          if (Object.hasOwn(s, "error")) fail();
          for (const key of fields)
            if (
              !Number.isFinite(s[key]) ||
              s[key] < 0 ||
              s[key] > 1e12 ||
              (key === "lcp" && !s[key])
            )
              fail();
        }
      }
    if (row.resources !== undefined) {
      checkResources(row, report.count);
      for (const items of Object.values(row.resources))
        for (const item of items ?? [])
          if (item.experiment && ++mediaTrials > 2) fail();
    }
  }
  if (report.policy !== undefined) checkedPolicy(report.policy);
  checkedPlan(report);
  return report;
}
const names = {
  bad: "Гірше",
  good: "Краще",
  flat: "У межах порога",
  noise: "Розкид",
  gap: "Пропуск",
  errors: "Помилки ресурсів",
};
export function analyzePR(report, memory) {
  validateReport(report);
  const build = (side) => ({
    plan: { count: report.count },
    pages: report.routes.map((row) => {
      const profiles = {};
      for (const device of ["mobile", "desktop"]) {
        const samples = row[side][device];
        profiles[device] = {
          samples,
          complete: samples.every((s) => !s.error),
        };
      }
      return { url: row.path, status: 200, html: true, profiles };
    }),
  });
  const a = build("base"),
    b = build("head");
  const rows = [],
    totals = { bad: 0, good: 0, flat: 0, unknown: 0 };
  let blocked = 0;
  for (const device of ["mobile", "desktop"]) {
    for (const page of comparePages(a, b, device)) {
      const raw = report.routes.find((r) => r.path === page.url);
      const excluded = [...raw.base[device], ...raw.head[device]].some(
        (s) => s.blocked > 0,
      );
      if (excluded) blocked++;
      for (const r of page.rows) {
        totals[
          ["good", "flat", "bad"].includes(r.status) ? r.status : "unknown"
        ]++;
        rows.push({ ...r, path: page.url, device, label: names[r.status] });
      }
    }
  }
  const order = ["bad", "good", "errors", "noise", "gap", "flat"];
  rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const gate = evaluateBudgets(report, rows);
  return {
    rows,
    totals,
    blocked,
    gate,
    causes: diagnose(report, checkedPlan(report), rows, gate, memory),
  };
}
export function formatPR(report, memory) {
  const { rows, totals: t, blocked, gate, causes } = analyzePR(report, memory);
  const plan = planText(report, rows);
  const show = (r) => r.status !== "flat" || r.key === "lcp";
  const line = (r) =>
    [
      "`" + r.path + "`",
      r.device,
      r.name + " " + r.unit,
      r.x?.mid ?? "—",
      r.y?.mid ?? "—",
      r.delta == null ? "—" : (r.delta > 0 ? "+" : "") + r.delta,
      r.label,
    ].join(" | ");
  return (
    [
      "## Pulse · PR #" + report.pr,
      "`" +
        report.base.slice(0, 12) +
        "` → `" +
        report.head.slice(0, 12) +
        "` · Chromium " +
        report.chromium +
        " × " +
        report.count,
      "**Гірше — " +
        t.bad +
        " · Краще — " +
        t.good +
        " · У межах порога — " +
        t.flat +
        " · Без висновку — " +
        t.unknown +
        "**",
      ...(gate ? [budgetMarkdown(gate)] : []),
      ...resourceMarkdown(report),
      ...(report.visual ? [visualMarkdown(report)] : []),
      ...(causes.length
        ? [
            "### Можливі причини · потребують перевірки",
            causes
              .slice(0, 12)
              .map((c) => "- " + causeText(c))
              .join("\n"),
            ...(causes.length > 12 ? ["Показано 12 із " + causes.length] : []),
          ]
        : []),
      ...(plan
        ? [
            "### План перевірки",
            plan.summary,
            ...(plan.warning ? ["**" + plan.warning + "**"] : []),
            plan.lines
              .map(
                (e) =>
                  "- " +
                  (e.selected ? "Виміряно" : "Пропущено") +
                  " · `" +
                  e.path +
                  "` · `" +
                  e.reason +
                  "`",
              )
              .join("\n"),
          ]
        : []),
      "URL | Профіль | Метрика | База | PR | Δ | Стан\n---|---|---|---:|---:|---:|---\n" +
        rows.filter(show).map(line).join("\n"),
      "Медіани локальних збірок. Стабільні метрики, крім LCP, приховано. Пар URL і профілів із заблокованими запитами — " +
        blocked +
        ". Пороги Pulse є орієнтирами. Перевірка не встановлює причину змін.",
    ].join("\n\n") + "\n"
  );
}
