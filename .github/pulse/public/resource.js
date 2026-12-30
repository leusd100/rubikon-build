// A cell is [CDP encoded bytes, longest request in ms, completed request count].
// null means no matching completion in this sample, not a zero-byte response.
export const resourceTypes = [
  "Document",
  "Stylesheet",
  "Image",
  "Media",
  "Font",
  "Script",
  "XHR",
  "Fetch",
  "Other",
];
export const resourceFile =
  /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,75}\.(?:js|mjs|css|png|jpe?g|avif|webp|svg|gif|ico|woff2?|ttf|webm|mp4)$/i;
export const mediaDelay = 1000;
export const resourceLimit = 24;
export function checkResources(route, count) {
  const check = (x) => {
    if (!x) throw Error("Невірна деталізація трафіку Pulse.");
  };
  const shape = (o, keys) =>
    o &&
    typeof o === "object" &&
    !Array.isArray(o) &&
    Object.keys(o).every((k) => keys.includes(k));
  const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;
  check(shape(route.resources, ["mobile", "desktop"]));
  for (const device of ["mobile", "desktop"]) {
    const list = route.resources[device];
    if (list === undefined) continue;
    check(Array.isArray(list) && list.length <= resourceLimit);
    const seen = new Set();
    const samples = [...route.base[device], ...route.head[device]];
    check(samples.every((s) => !s.error && !s.errors && !s.blocked));
    const sums = samples.map(() => 0);
    for (const item of list) {
      check(
        shape(item, [
          "id",
          "type",
          "file",
          "cells",
          "beforeId",
          "beforeFile",
          "states",
          "compared",
          "experiment",
        ]) &&
          typeof item.id === "string" &&
          /^[0-9a-f]{16}$/.test(item.id) &&
          !seen.has(item.id) &&
          resourceTypes.includes(item.type),
      );
      seen.add(item.id);
      if (item.file !== undefined)
        check(typeof item.file === "string" && resourceFile.test(item.file));
      check(
        Array.isArray(item.cells) &&
          item.cells.length === 2 * count &&
          item.cells.some(Boolean),
      );
      if (item.states !== undefined)
        check(
          Array.isArray(item.states) &&
            item.states.length === 2 * count &&
            item.states.every((x) =>
              [null, "pending", "failed", "cancelled", "mixed"].includes(x),
            ),
        );
      if (item.experiment !== undefined) {
        const e = item.experiment;
        const series = (v) =>
          Array.isArray(v) &&
          v.length === 3 &&
          v.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 120000);
        check(
          item.type === "Media" &&
            ((shape(e, ["reason"]) &&
              ["target", "content", "incomplete"].includes(e.reason)) ||
              (shape(e, ["control", "delayed", "delay"]) &&
                e.delay === mediaDelay &&
                series(e.control) &&
                series(e.delayed))),
        );
      }
      if (item.compared !== undefined)
        check(item.type === "Script" && item.compared === true);
      if (item.beforeId !== undefined) {
        check(
          item.type === "Script" &&
            typeof item.beforeId === "string" &&
            /^[0-9a-f]{16}$/.test(item.beforeId) &&
            !seen.has(item.beforeId) &&
            item.cells.every(Boolean) &&
            !item.states,
        );
        seen.add(item.beforeId);
      }
      if (item.beforeFile !== undefined)
        check(
          !!item.beforeId &&
            typeof item.beforeFile === "string" &&
            resourceFile.test(item.beforeFile),
        );
      item.cells.forEach((cell, i) => {
        if (cell === null) return;
        check(
          Array.isArray(cell) &&
            cell.length === 3 &&
            cell.every(valid) &&
            cell[2] > 0 &&
            cell[2] <= 2000,
        );
        sums[i] += cell[0];
        check(sums[i] <= samples[i].bytes);
      });
      if (item.experiment) {
        const row = { ...item };
        explainTransfer(row, samples, count);
        check(
          row.explains &&
            (item.cells.slice(count).some(Boolean) ||
              item.states?.slice(count).some(Boolean)),
        );
      }
    }
  }
}
const resourceValues = (cells) => cells.map((c) => c?.[0] ?? 0);
const resourceMedian = (arr) =>
  [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
export function resourceStats(cells) {
  const values = resourceValues(cells);
  const present = cells.filter(Boolean);
  return {
    mid: resourceMedian(values),
    spread: Math.max(...values) - Math.min(...values),
    hits: present.length,
    ms: present.length ? resourceMedian(present.map((c) => c[1])) : null,
  };
}
const transferSpan = (values) => Math.max(...values) - Math.min(...values);
const stateNames = {
  pending: "ще тривав",
  failed: "помилка",
  cancelled: "скасовано",
  mixed: "різні стани",
};
export function transferState(value) {
  return stateNames[value] ?? "немає завершення";
}

export function mediaVerdict({ reason, control, delayed }) {
  const prefix =
    "Експеримент на PR · затримка відео на " + mediaDelay + " мс. ";
  if (reason)
    return (
      prefix +
      "Без висновку. " +
      {
        target: "Запит або відповідь відео не підтверджено в усіх запусках.",
        content: "Змінився LCP-елемент, текст або знімок сторінки.",
        incomplete: "Не вдалося отримати всі коректні вимірювання.",
      }[reason]
    );
  const a = resourceMedian(control),
    b = resourceMedian(delayed),
    delta = b - a;
  const separate =
    Math.max(...control) < Math.min(...delayed) ||
    Math.max(...delayed) < Math.min(...control);
  const result =
    !separate || Math.abs(delta) < Math.max(200, a * 0.1)
      ? "Немає чіткого сигналу"
      : delta < 0
        ? "Із затримкою LCP покращився"
        : "Із затримкою LCP погіршився";
  return (
    prefix +
    result +
    ". Медіана LCP " +
    a +
    " → " +
    b +
    " мс (Δ " +
    (delta > 0 ? "+" : "") +
    delta +
    " мс). Контроль [" +
    control.join(", ") +
    "], затримка [" +
    delayed.join(", ") +
    "] мс."
  );
}
// Compare repeats within a single build only, so revision and device never confound the split.
function explainTransfer(row, samples, count) {
  const notes = [];
  if (row.experiment) {
    notes.push(mediaVerdict(row.experiment));
  }
  if (row.beforeId)
    notes.push(
      "Змінився шлях JS. Вміст файлів обох збірок однаковий за SHA-256.",
    );
  for (const [name, start] of [
    ["База", 0],
    ["PR", count],
  ]) {
    const readings = samples.slice(start, start + count);
    const cells = row.cells.slice(start, start + count);
    const values = resourceValues(cells);
    const statuses =
      row.states?.slice(start, start + count).filter(Boolean) ?? [];
    if (statuses.length)
      notes.push(
        name +
          " · повтори з незавершеними запитами — " +
          statuses.map(transferState).join(", ") +
          ".",
      );
    const span = transferSpan(values);
    if (span > 1024) {
      const total = transferSpan(readings.map((s) => s.bytes));
      const rest = transferSpan(readings.map((s, i) => s.bytes - values[i]));
      const cause = cells.every(Boolean)
        ? new Set(cells.map((c) => c[2])).size > 1
          ? "змінювалась кількість завершень"
          : "змінювався обсяг передачі"
        : "завершення є лише в частині повторів";
      notes.push(
        name +
          " · " +
          cause +
          ". Розкид трафіку сторінки " +
          total +
          " Б, після віднімання цих байтів — " +
          rest +
          " Б.",
      );
      if (total > 1024 && rest <= 1024) row.explains = true;
    }
    const withRequest = readings.filter((_, i) => cells[i]).map((s) => s.lcp);
    const without = readings.filter((_, i) => !cells[i]).map((s) => s.lcp);
    if (withRequest.length && without.length) {
      const range = (v) =>
        [...new Set([Math.min(...v), Math.max(...v)])].join("–") +
        " мс (n=" +
        v.length +
        ")";
      notes.push(
        name +
          " · LCP із завершенням " +
          range(withRequest) +
          ", без завершення " +
          range(without) +
          ".",
      );
    }
  }
  return notes;
}
function suggestScriptPairs(rows) {
  const candidates = new Map();
  for (const row of rows) {
    if (row.type !== "Script" || row.compared || row.beforeId || row.states)
      continue;
    const series = row.cells.filter(Boolean);
    if (
      series.length !== row.cells.length / 2 ||
      (row.base.hits && row.head.hits) ||
      !series[0][0] ||
      !series.every((c) => c[0] === series[0][0] && c[2] === 1)
    )
      continue;
    const size = series[0][0];
    if (!candidates.has(size)) candidates.set(size, []);
    candidates.get(size).push(row);
  }
  for (const pair of candidates.values()) {
    if (pair.length !== 2 || pair[0].base.hits === pair[1].base.hits) continue;
    for (const row of pair) {
      const other = pair.find((x) => x !== row);
      row.possibleId = other.id;
      row.notes.push(
        "Такий самий обсяг передачі в #" +
          other.id.slice(0, 10) +
          ". Можлива зміна шляху JS, збіг вмісту не підтверджено.",
      );
    }
  }
}
export function resourceGroups(report) {
  const groups = [];
  for (const route of report.routes)
    for (const device of ["mobile", "desktop"]) {
      const items = route.resources?.[device];
      if (!items) continue;
      const count = report.count;
      const samples = [...route.base[device], ...route.head[device]];
      const rest = samples.map((s) => s.bytes);
      const rows = items.map((item) => {
        const base = resourceStats(item.cells.slice(0, count)),
          head = resourceStats(item.cells.slice(count));
        item.cells.forEach((cell, i) => (rest[i] -= cell?.[0] ?? 0));
        const delta = head.mid - base.mid;
        const label =
          !base.hits && head.hits === count
            ? "Лише PR"
            : !head.hits && base.hits === count
              ? "Лише база"
              : base.hits < count || head.hits < count
                ? "Не в кожному повторі"
                : Math.max(base.spread, head.spread) > 1024
                  ? "Розкид"
                  : Math.abs(delta) > 1024
                    ? "Зміна обсягу"
                    : Math.abs(head.ms - base.ms) >= 100
                      ? "Зміна часу запиту"
                      : "Стабільно";
        return { ...item, base, head, delta, label };
      });
      for (const row of rows) row.notes = explainTransfer(row, samples, count);
      suggestScriptPairs(rows);
      const priority = (r) =>
        r.experiment
          ? 5
          : r.explains
            ? 4
            : r.states
              ? 3
              : r.possibleId
                ? 0
                : r.label === "Стабільно"
                  ? 1
                  : 2;
      rows.sort((a, b) => priority(b) - priority(a));
      const lcp = (side) =>
        resourceMedian(route[side][device].map((s) => s.lcp));
      groups.push({
        lcpSamples: [...route.base[device], ...route.head[device]].map(
          (s) => s.lcp,
        ),
        path: route.path,
        device,
        rows,
        rest,
        count,
        lcp: [lcp("base"), lcp("head")],
      });
    }
  return groups;
}
export const resourceTitle = (row) =>
  [
    row.type,
    row.beforeId
      ? (row.beforeFile ?? "#" + row.beforeId.slice(0, 10)) + " →"
      : null,
    row.file,
    "#" + row.id.slice(0, 10),
  ]
    .filter(Boolean)
    .join(" ");
export function resourceMarkdown(report) {
  const groups = resourceGroups(report);
  if (!groups.length) return [];
  const lines = [
    "### Resource Intelligence",
    "Медіани в байтах. Знак ∅ означає відсутність завершених запитів у всій серії. Час запиту не визначає вплив на LCP.",
  ];
  for (const g of groups) {
    const show = g.rows
      .filter(
        (r) =>
          (r.label !== "Стабільно" || r.notes.length) &&
          !(r.possibleId && r.base.hits),
      )
      .slice(0, 3);
    if (!show.length) continue;
    lines.push(
      "**`" +
        g.path +
        "` · " +
        g.device +
        "** · LCP " +
        g.lcp.join(" → ") +
        " мс",
    );
    for (const r of show)
      lines.push(
        "- `" +
          resourceTitle(r) +
          "` · " +
          r.label +
          " · " +
          [r.base, r.head]
            .map((x) =>
              x.hits
                ? x.mid +
                  " Б · " +
                  x.ms +
                  " мс (" +
                  x.hits +
                  "/" +
                  g.count +
                  ")"
                : "∅",
            )
            .join(" → ") +
          " · Δ " +
          r.delta +
          " Б" +
          (r.notes.length ? " · " + r.notes.join(" ") : ""),
      );
  }
  if (lines.length === 2)
    lines.push("Серед показаних ресурсів немає помітних змін обсягу.");
  return lines;
}
