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
        shape(item, ["id", "type", "file", "cells"]) &&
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
  [row.type, row.file, "#" + row.id.slice(0, 10)].filter(Boolean).join(" ");
export function resourceMarkdown(report) {
  const groups = resourceGroups(report);
  if (!groups.length) return [];
  const lines = [
    "### Resource Intelligence",
    "Медіани в байтах. Знак ∅ означає відсутність завершених запитів у всій серії. Час запиту не визначає вплив на LCP.",
  ];
  for (const g of groups) {
    const show = g.rows.filter((r) => r.label !== "Стабільно").slice(0, 3);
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
          " Б",
      );
  }
  if (lines.length === 2)
    lines.push("Серед показаних ресурсів немає помітних змін обсягу.");
  return lines;
}
