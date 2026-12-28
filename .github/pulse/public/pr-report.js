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
  }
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
export function analyzePR(report) {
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
  return { rows, totals, blocked };
}
export function formatPR(report) {
  const { rows, totals: t, blocked } = analyzePR(report);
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
      "URL | Профіль | Метрика | База | PR | Δ | Стан\n---|---|---|---:|---:|---:|---\n" +
        rows.filter(show).map(line).join("\n"),
      "Медіани локальних збірок. Стабільні метрики, крім LCP, приховано. Пар URL і профілів із заблокованими запитами — " +
        blocked +
        ". Пороги Pulse є орієнтирами. Перевірка не встановлює причину змін.",
    ].join("\n\n") + "\n"
  );
}
