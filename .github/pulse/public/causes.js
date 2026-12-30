const strategyNames = {
  control: "Поточний PR",
  defer: "defer",
  async: "async",
  paint: "Після FCP",
};
const failures = {
  content: "Змінився вигляд, контент або CLS",
  target: "Скрипт не вдалося ізолювати",
  incomplete: "Помилка або неповний прогін",
  drift: "Контрольна серія не відтворила регресію",
};
export function checkedSimulation(input) {
  const invalid = () => {
    throw Error("Некоректна симуляція Pulse.");
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const reason = (v) =>
    typeof v === "string" && ["content", "target", "incomplete"].includes(v);
  if (Object.keys(input).length === 1 && reason(input.reason))
    return { reason: input.reason };
  if (Object.keys(input).length !== 4) invalid();
  const result = {};
  for (const key of Object.keys(strategyNames)) {
    const values = input[key];
    if (key !== "control" && reason(values)) result[key] = values;
    else if (
      Array.isArray(values) &&
      values.length === 3 &&
      values.every((v) => Number.isSafeInteger(v) && v > 0 && v <= 120000)
    )
      result[key] = [...values];
    else invalid();
  }
  return result;
}
export function simulationResult(data, lcp) {
  const skip = (reason) => ({ rows: [], summary: failures[reason], reason });
  if (data.reason) return skip(data.reason);
  if (trialResult({ control: data.control, empty: data.control }, lcp).reason)
    return skip("drift");
  const rows = Object.entries(strategyNames).map(([key, label]) => {
    const values = data[key];
    if (typeof values === "string")
      return { key, label, status: "inconclusive", reason: failures[values] };
    const r = trialResult({ control: data.control, empty: values }, lcp);
    return {
      key,
      label,
      values,
      median: r.after,
      delta: r.deltaMs,
      status: key === "control" ? "control" : r.status,
    };
  });
  const faster = rows.filter((r) => r.status === "faster");
  const best = faster.find((r) =>
    rows
      .slice(1)
      .every(
        (o) =>
          o === r ||
          (o.values &&
            Math.min(...o.values) - Math.max(...r.values) >=
              Math.max(100, o.median * 0.1)),
      ),
  );
  const summary = best
    ? "Найменший стабільний LCP · " + best.label
    : faster.length > 1
      ? "Кілька варіантів прискорили показ. Однозначного лідера немає."
      : faster.length === 1
        ? "Стабільне прискорення · " + faster[0].label
        : "Стабільне прискорення не підтверджено.";
  return { rows, summary, best: best?.key ?? null };
}
// Recompute from samples at read time. Never trust a verdict in a PR artifact.
export function checkedTrial(t) {
  const reject = () => {
    throw Error("Некоректні виміри експерименту Pulse.");
  };
  if (!t || typeof t !== "object" || Array.isArray(t)) reject();
  if (
    Object.keys(t).length === 1 &&
    ["content", "target", "incomplete"].includes(t.reason)
  )
    return { reason: t.reason };
  if (Object.keys(t).length !== 2) reject();
  for (const s of [t.control, t.empty]) {
    if (
      !Array.isArray(s) ||
      s.length !== 3 ||
      !s.every((v) => Number.isSafeInteger(v) && v > 0 && v <= 120000)
    )
      reject();
  }
  return { control: [...t.control], empty: [...t.empty] };
}
export function trialResult(samples, metric) {
  if (samples.reason) {
    const reason = {
      content: "Змінився вигляд сторінки, текст або LCP-елемент.",
      target: "Не вдалося однозначно ізолювати ресурс.",
      incomplete: "Помилка сторінки або неповні виміри.",
    }[samples.reason];
    return {
      status: "inconclusive",
      reason: samples.reason,
      summary: "Без висновку. " + reason,
    };
  }
  const { control, empty } = samples;
  const middle = (a) => [...a].sort((x, y) => x - y)[1];
  const before = middle(control),
    after = middle(empty);
  const threshold = Math.max(200, before * 0.1);
  const reproduced =
    Math.min(...control) - metric.x.max >= metric.limit &&
    Math.abs(before - metric.y.mid) <= Math.max(200, metric.y.mid * 0.2);
  if (!reproduced)
    return {
      status: "inconclusive",
      reason: "drift",
      summary:
        "Без висновку. Контрольна серія не відтворила регресію в межах допуску.",
    };
  const improved = Math.min(...control) - Math.max(...empty) >= threshold;
  const worse = Math.min(...empty) - Math.max(...control) >= threshold;
  const status = improved ? "faster" : worse ? "slower" : "uncertain";
  const label = improved
    ? "LCP зменшився на " + (before - after) + " мс."
    : worse
      ? "LCP зріс на " + (after - before) + " мс."
      : "Стабільного ефекту за порогом Pulse не виявлено.";
  return {
    status,
    control,
    empty,
    before,
    after,
    deltaMs: after - before,
    summary:
      label +
      " Медіани LCP · PR " +
      before +
      " мс → порожня відповідь " +
      after +
      " мс. По 3 виміри. Це лабораторний сценарій.",
  };
}
// Only consume validated plan entries and measurement rows. No file contents
// or resource addresses are needed in the browser, archive or MCP response.
export function diagnose(report, plan, rows, gate, memory) {
  const result = [];
  for (const route of report.routes) {
    const { path } = route;
    const entry = plan?.entries.find((e) => e.path === path);
    for (const device of ["mobile", "desktop"]) {
      const same = (r) => r.path === path && r.device === device;
      const bad = rows.filter((r) => same(r) && r.status === "bad");
      const breaches =
        gate?.findings.filter((f) => same(f) && f.code === "exceeded") ?? [];
      if (
        [...route.base[device], ...route.head[device]].some(
          (s) => s.error || s.errors || s.blocked,
        )
      )
        continue;
      const assets = route.assets?.[device];
      const render = bad.filter((r) => r.key === "lcp" || r.key === "fcp");
      const metrics = render.map(
        (r) => r.name + " " + r.x.mid + " → " + r.y.mid + " мс",
      );
      const chain =
        entry?.reason === "dependency" && entry.revision === "head"
          ? entry.chain
          : null;
      function add(keys, confidence, title, evidence, verify, match) {
        const history =
          memory?.items
            .filter(
              (i) =>
                same(i) && i.current && i.prCount > 1 && keys.includes(i.key),
            )
            .map((i) => ({
              key: i.key,
              name: i.name,
              prCount: i.prCount,
              lastRecovery: i.lastRecovery,
            })) ?? [];
        const lcp = render.find((r) => r.key === "lcp");
        const trial =
          match?.trial && lcp ? trialResult(match.trial, lcp) : null;
        result.push({
          ...(trial ? { trial } : {}),
          ...(match?.simulation && trial?.status === "faster"
            ? { simulation: simulationResult(match.simulation, lcp) }
            : {}),
          path,
          device,
          keys,
          confidence,
          title,
          evidence,
          verify:
            trial?.status === "faster"
              ? "Перевірте відкладене завантаження зі справжнім ресурсом та повторіть виміри і функціональні тести."
              : verify,
          history,
          ...(match
            ? { chain, file: chain.at(-1), line: match.line, kind: match.kind }
            : {}),
        });
      }
      if (
        assets?.newBlockers &&
        (render.length || breaches.some((f) => f.key === "newBlockers"))
      ) {
        const matches =
          entry?.matches?.filter((m) => m.device === device) ?? [];
        const evidence = [
          ...metrics,
          "Нових блокувальних шляхів у всіх " +
            report.count +
            " повторах — " +
            assets.newBlockers,
        ];
        const keys = [...render.map((r) => r.key), "newBlockers"];
        for (const m of matches) {
          const name =
            m.kind === "JS" ? "Скрипт без async і defer" : "Таблиця стилів";
          const verify =
            m.kind === "JS"
              ? "На локальній копії відкладіть завантаження лише цього скрипта. Перевірте порядок виконання й повторіть виміри."
              : "На локальній копії ізолюйте підключення цієї таблиці стилів. Повторіть виміри й перевірте вигляд сторінки.";
          add(
            keys,
            assets.variableBlockers || matches.length > 1 ? "medium" : "high",
            name + " збігається з новим блокувальним ресурсом",
            [
              ...evidence,
              "У зміненому JSX з’явився тег із тим самим шляхом і типом ресурсу.",
            ],
            verify,
            m,
          );
        }
        if (!matches.length)
          add(
            keys,
            "medium",
            "Новий ресурс блокує відображення",
            evidence,
            "Зіставте renderBlockingStatus і час першого показу. Перевірте, чи змінився тільки хеш у назві файлу.",
          );
      }
      if (assets) {
        for (const [key, name, verify] of [
          [
            "jsBytes",
            "JavaScript",
            "Порівняйте склад чанків та імпорти, які потрапили в початкове завантаження.",
          ],
          [
            "cssBytes",
            "CSS",
            "Перевірте дублювання стилів у завантажених файлах.",
          ],
          [
            "imageBytes",
            "Зображення",
            "Зіставте фактичні розміри зображень і вибрані браузером варіанти srcset.",
          ],
        ]) {
          const bytes = bad.find((r) => r.key === "bytes");
          if (!bytes && !breaches.some((f) => f.key === key)) continue;
          const series = (side) =>
            assets[side].map((s) => s[key]).sort((a, b) => a - b);
          const x = series("base"),
            y = series("head"),
            mid = Math.floor(report.count / 2);
          if (
            y[0] <= x.at(-1) ||
            (!breaches.some((f) => f.key === key) &&
              y[mid] - x[mid] < bytes.delta * 0.1)
          )
            continue;
          add(
            bytes ? [key, "bytes"] : [key],
            "medium",
            name + " · збільшився обсяг переданих даних",
            [
              x[mid] + " → " + y[mid] + " Б (+" + (y[mid] - x[mid]) + " Б)",
              ...(bytes ? ["Загальний приріст · " + bytes.delta + " Б"] : []),
            ],
            verify,
          );
        }
      }
      const ttfb = bad.find((r) => r.key === "ttfb");
      if (ttfb)
        add(
          ["ttfb", ...render.map((r) => r.key)],
          "medium",
          "Зросло очікування першого байта",
          ["TTFB " + ttfb.x.mid + " → " + ttfb.y.mid + " мс", ...metrics],
          "Повторіть запити з однаково прогрітим кешем і порівняйте час серверного рендерингу.",
        );
      const unexplained = bad.filter(
        (r) => !result.some((i) => same(i) && i.keys.includes(r.key)),
      );
      if (unexplained.length && chain)
        add(
          unexplained.map((r) => r.key),
          "low",
          "Змінена залежність маршруту",
          [unexplained.map((r) => r.name).join(", "), chain.join(" → ")],
          "Перевірте diff цієї залежності та повторіть виміри з ізольованою зміною. Зв’язок із метрикою не підтверджено.",
        );
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return result.sort((a, b) => rank[a.confidence] - rank[b.confidence]);
}
export function causeText(c) {
  const level = { high: "Висока", medium: "Середня", low: "Низька" }[
    c.confidence
  ];
  return [
    c.path + " · " + c.device + " · " + c.title,
    level + " впевненість у збігу",
    ...(c.chain ? [c.chain.join(" → ") + ":" + c.line] : []),
    ...c.evidence,
    ...(c.trial ? ["Експеримент · " + c.trial.summary] : []),
    ...(c.simulation
      ? [
          "Симуляція JS · " + c.simulation.summary,
          ...c.simulation.rows.map(
            (r) => r.label + " · " + (r.reason ?? r.median + " мс"),
          ),
          "Перевірте роботу сторінки та порядок виконання скриптів.",
        ]
      : []),
    ...c.history.map(
      (h) =>
        h.name +
        " · PR із регресією — " +
        h.prCount +
        (h.lastRecovery ? " · відновлення в PR #" + h.lastRecovery.pr : ""),
    ),
    c.verify,
  ].join(" · ");
}
