export const metrics = [
  ["lcp", "LCP", "мс", 200, 0.1],
  ["fcp", "FCP", "мс", 100, 0.1],
  ["ttfb", "TTFB", "мс", 100, 0.15],
  ["cls", "CLS", "", 0.02, 0],
  ["bytes", "Передано", "Б", 10240, 0.05],
  ["requests", "Запити", "", 2, 0.05],
];
function readings(page, device, key, count) {
  const profile = page.profiles?.[device];
  if (
    !page.html ||
    page.status !== 200 ||
    !profile?.complete ||
    profile.samples?.length !== count
  )
    return null;
  const values = profile.samples.map((s) => (s.error ? null : s[key]));
  if (
    !values.every(
      (n) => Number.isFinite(n) && n >= 0 && (key !== "lcp" || n > 0),
    )
  )
    return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    values,
    min: sorted[0],
    max: sorted.at(-1),
    mid: sorted[Math.floor(count / 2)],
  };
}
// Compatibility of the browser, plan and environment is enforced by the server.
export function comparePages(before, after, device) {
  const index = (r) => new Map(r.pages.map((p) => [p.url, p]));
  const left = index(before),
    right = index(after),
    count = after.plan.count;
  return [...new Set([...right.keys(), ...left.keys()])].map((url) => {
    const a = left.get(url),
      b = right.get(url);
    if (!a || !b) return { url, coverage: a ? "absent" : "added", rows: [] };
    const failedResources = [a, b].some((p) =>
      p.profiles?.[device]?.samples?.some((s) => s.errors > 0),
    );
    const rows = metrics.map(([key, name, unit, floor, ratio]) => {
      const x = readings(a, device, key, count),
        y = readings(b, device, key, count);
      if (!x || !y) return { name, key, unit, x, y, status: "gap" };
      const delta = +(y.mid - x.mid).toFixed(8);
      const limit = Math.max(floor, x.mid * ratio);
      // Small transfer differences can separate otherwise matching samples.
      // Keep the original values and require the usual spread or median shift.
      const tolerance = key === "bytes" ? 1024 : 0;
      const overlap = Math.max(y.min - x.max, x.min - y.max) <= tolerance;
      const noisy =
        overlap &&
        (Math.max(x.max - x.min, y.max - y.min) >= limit ||
          Math.abs(delta) >= limit);
      const status = failedResources
        ? "errors"
        : count === 1
          ? "once"
          : noisy
            ? "noise"
            : Math.abs(delta) < limit
              ? "flat"
              : delta > 0
                ? "bad"
                : "good";
      return { key, name, unit, x, y, delta, limit, status };
    });
    return { url, rows };
  });
}
