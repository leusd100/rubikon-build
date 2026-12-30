// The browser, CI and MCP recompute the decision from the same measurements.
export const budgetMetrics = {
  lcp: ["LCP", "мс"],
  fcp: ["FCP", "мс"],
  ttfb: ["TTFB", "мс"],
  cls: ["CLS", ""],
  requests: ["Запити", ""],
  bytes: ["Загалом", "Б"],
  jsBytes: ["JavaScript", "Б"],
  cssBytes: ["CSS", "Б"],
  imageBytes: ["Зображення", "Б"],
  newBlockers: ["Нові блокувальні ресурси", ""],
};
const assetKeys = ["jsBytes", "cssBytes", "imageBytes"];
function requireBudget(value) {
  if (!value) throw Error("Невірний формат бюджету або ресурсів Pulse.");
}
const budgetNumber = (n) => Number.isFinite(n) && n >= 0 && n <= 1e12;
const budgetObject = (o, keys) =>
  o &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.keys(o).every((k) => keys.includes(k));
export function checkedPolicy(policy) {
  requireBudget(
    budgetObject(policy, ["mode", "rules"]) &&
      ["advisory", "enforce"].includes(policy.mode) &&
      budgetObject(policy.rules, Object.keys(budgetMetrics)) &&
      Object.keys(policy.rules).length,
  );
  for (const [key, r] of Object.entries(policy.rules)) {
    requireBudget(
      budgetObject(r, ["severity", "max", "growth"]) &&
        ["critical", "warning"].includes(r.severity) &&
        ("max" in r || "growth" in r),
    );
    for (const k of ["max", "growth"])
      if (k in r) requireBudget(budgetNumber(r[k]));
    if (key === "newBlockers")
      requireBudget(!("growth" in r) && Number.isInteger(r.max));
  }
  return policy;
}
export function checkedAssets(assets, count) {
  requireBudget(budgetObject(assets, ["mobile", "desktop"]));
  for (const device of ["mobile", "desktop"]) {
    const profile = assets[device];
    if (profile === null) continue;
    requireBudget(
      budgetObject(profile, [
        "base",
        "head",
        "newBlockers",
        "variableBlockers",
      ]) &&
        typeof profile.variableBlockers === "boolean" &&
        Number.isInteger(profile.newBlockers) &&
        profile.newBlockers >= 0 &&
        profile.newBlockers <= 500,
    );
    for (const side of ["base", "head"]) {
      const samples = profile[side];
      requireBudget(
        Array.isArray(samples) &&
          samples.length === count &&
          samples.every(
            (s) =>
              budgetObject(s, assetKeys) &&
              assetKeys.every(
                (k) => budgetNumber(s[k]) && Number.isInteger(s[k]),
              ),
          ),
      );
    }
  }
  return assets;
}
function budgetStats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: sorted[0],
    mid: sorted[Math.floor(sorted.length / 2)],
    max: sorted.at(-1),
  };
}
export function evaluateBudgets(report, rows) {
  if (report.policy === undefined) return null;
  const { mode, rules } = checkedPolicy(report.policy);
  const findings = [],
    checks = [];
  const add = (code, message, path = "", device = "") =>
    findings.push({ code, message, path, device, severity: "review" });
  if (report.impactPlan?.entries.some((e) => !e.selected))
    add("partial", "Частину маршрутів пропущено");
  if (report.visual?.profiles?.some?.((p) => p?.status !== "same"))
    add("visual", "Перевірте зміни або неповні візуальні виміри");
  for (const route of report.routes)
    for (const device of ["mobile", "desktop"]) {
      const path = route.path;
      const samples = [...route.base[device], ...route.head[device]];
      if (samples.some((s) => s.error || s.errors || s.blocked)) {
        add(
          "incomplete",
          "Є помилки або заблоковані запити. Потрібен повторний прогін",
          path,
          device,
        );
        continue;
      }
      const own = rows.filter((r) => r.path === path && r.device === device);
      const assets = route.assets?.[device];
      if (
        !assets &&
        Object.keys(rules).some(
          (k) => assetKeys.includes(k) || k === "newBlockers",
        )
      )
        add("missing", "Неповні дані ресурсів", path, device);
      if (assets?.variableBlockers)
        add(
          "variable",
          "Блокувальні ресурси відрізняються між прогонами",
          path,
          device,
        );
      for (const [key, rule] of Object.entries(rules)) {
        const metric = own.find((r) => r.key === key);
        if (!metric && !assets) continue;
        const stats = (side) =>
          key === "newBlockers"
            ? budgetStats([side === "head" ? assets.newBlockers : 0])
            : budgetStats(assets[side].map((s) => s[key]));
        const x = metric ? metric.x : stats("base"),
          y = metric ? metric.y : stats("head");
        if (!x || !y) continue;
        const [name, unit] = budgetMetrics[key];
        const growth = +(y.mid - x.mid).toFixed(8);
        const record = {
          path,
          device,
          key,
          name,
          unit,
          base: x.mid,
          head: y.mid,
          growth,
        };
        checks.push(record);
        for (const kind of ["growth", "max"]) {
          if (!(kind in rule)) continue;
          const limit = rule[kind];
          const exceeds = kind === "growth" ? growth > limit : y.mid > limit;
          if (!exceeds) continue;
          const existing = kind === "max" && x.mid > limit;
          const stable =
            metric?.status !== "noise" &&
            (kind === "growth"
              ? +(y.min - x.max).toFixed(8) > limit
              : x.max <= limit && y.min > limit);
          const code = existing
            ? "existing"
            : stable
              ? "exceeded"
              : "uncertain";
          const severity = code === "exceeded" ? rule.severity : "review";
          findings.push({ ...record, kind, limit, code, severity });
        }
      }
      const noise = own.filter(
        (r) => !["good", "bad", "flat"].includes(r.status),
      );
      if (noise.length)
        add(
          "noise",
          "Нестабільні виміри · " + noise.map((r) => r.name).join(", "),
          path,
          device,
        );
      for (const r of own.filter((r) => r.status === "bad")) {
        if (
          !findings.some(
            (f) => f.path === path && f.device === device && f.key === r.key,
          )
        )
          add(
            "regression",
            r.name + " · погіршення за порогом Pulse",
            path,
            device,
          );
      }
    }
  const order = ["critical", "warning", "review"];
  findings.sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  );
  const verdict = findings.some((f) => f.severity === "critical")
    ? "block"
    : findings.length
      ? "review"
      : "pass";
  return {
    mode,
    verdict,
    failCI: mode === "enforce" && verdict === "block",
    findings,
    checks,
  };
}
export function budgetTitle(gate) {
  return {
    pass: "Бюджети дотримано",
    review: "Перевірте перед злиттям",
    block: "Рекомендовано відкласти злиття",
  }[gate.verdict];
}
export function budgetLine(f) {
  const prefix = f.path ? f.path + " · " + f.device + " · " : "";
  if (f.message) return prefix + f.message;
  const unit = f.unit ? " " + f.unit : "";
  const reason =
    f.code === "existing"
      ? "Перевищення вже було в базі"
      : f.code === "uncertain"
        ? "Нестабільне перевищення"
        : f.severity === "critical"
          ? "Критично"
          : "Попередження";
  const limit = f.kind === "growth" ? "ліміт приросту" : "ліміт";
  const value = f.key === "newBlockers" ? f.head : f.base + " → " + f.head;
  return (
    prefix +
    f.name +
    " · " +
    value +
    unit +
    " · " +
    limit +
    " " +
    f.limit +
    unit +
    " · " +
    reason
  );
}
export function budgetMarkdown(gate) {
  if (!gate) return "";
  const visible = gate.findings.slice(0, 24);
  return [
    "### " + budgetTitle(gate),
    gate.mode === "advisory" ? "Дорадчий режим" : "Контроль у CI",
    ...visible.map((f) => "- " + budgetLine(f)),
    ...(visible.length < gate.findings.length
      ? ["Ще " + (gate.findings.length - visible.length) + " у звіті Pulse."]
      : []),
  ].join("\n");
}
