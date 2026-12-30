// Never put screenshots, visible labels or arbitrary DOM attributes into the PR archive.
const properties = [
  "fontFamily",
  "fontWeight",
  "fontSize",
  "lineHeight",
  "letterSpacing",
  "margin",
  "padding",
];
export function evidence(route, profiles) {
  return {
    route,
    profiles: profiles.map((p) => ({
      width: p.width,
      ...(p.baseline ? { baseline: p.baseline } : {}),
      height: p.height,
      status: p.status,
      changed: p.changed,
      truncated: p.truncated,
      total: p.issues.length,
      issues: p.issues
        .slice(0, 12)
        .map(({ type, selector, other, rect, pixels, changes }) => ({
          type,
          selector,
          other,
          rect,
          pixels,
          changes,
        })),
    })),
  };
}
export function validateEvidence(report) {
  const v = report.visual;
  if (v === undefined) return;
  const check = (x) => {
    if (!x) throw Error("Invalid visual evidence");
  };
  const num = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
  const string = (x) =>
    typeof x === "string" &&
    x.length > 0 &&
    x.length <= 512 &&
    !/[\u0000-\u001f\u007f]/.test(x);
  check(
    v &&
      JSON.stringify(v).length <= 90000 &&
      report.routes.some((r) => r.path === v.route) &&
      Array.isArray(v.profiles) &&
      v.profiles.length === 3,
  );
  for (const [i, p] of v.profiles.entries()) {
    check(
      p &&
        p.width === [390, 768, 1440][i] &&
        (p.baseline === undefined ||
          (typeof p.baseline === "string" &&
            /^[a-f0-9]{64}$/.test(p.baseline))) &&
        num(p.height, 12000) &&
        p.height > 0 &&
        num(p.changed, p.width * p.height) &&
        typeof p.truncated === "boolean" &&
        (!p.truncated || p.status === "incomplete") &&
        ["inspect", "same", "changed", "unstable", "incomplete"].includes(
          p.status,
        ),
    );
    check(
      Array.isArray(p.issues) &&
        num(p.total, 10000) &&
        p.issues.length === Math.min(12, p.total) &&
        (p.status === "inspect") === p.total > 0,
    );
    if (p.status === "same") check(!p.changed);
    for (const issue of p.issues) {
      check(
        issue &&
          [
            "scroll",
            "clipped",
            "absent",
            "image",
            "outside",
            "overlap",
            "style",
          ].includes(issue.type),
      );
      if (issue.type === "scroll") check(num(issue.pixels, 10000000));
      else
        check(
          string(issue.selector) &&
            Array.isArray(issue.rect) &&
            issue.rect.length === 4 &&
            issue.rect.every((v) => num(Math.abs(v), 10000000)),
        );
      if (issue.type === "overlap") check(string(issue.other));
      if (issue.type === "style")
        check(
          Array.isArray(issue.changes) &&
            issue.changes.length > 0 &&
            issue.changes.length <= properties.length &&
            issue.changes.every(
              (c) =>
                properties.includes(c.property) &&
                string(c.from) &&
                string(c.to),
            ),
        );
    }
  }
  return {
    route: v.route,
    profiles: v.profiles.map(
      ({
        width,
        baseline,
        height,
        status,
        changed,
        truncated,
        total,
        issues,
      }) => ({
        ...(baseline ? { baseline } : {}),
        width,
        height,
        status,
        changed,
        truncated,
        total,
        issues: issues.map(
          ({ type, selector, other, rect, pixels, changes }) =>
            type === "scroll"
              ? { type, pixels }
              : {
                  type,
                  selector,
                  rect,
                  ...(type === "overlap" ? { other } : {}),
                  ...(type === "style"
                    ? {
                        changes: changes.map(({ property, from, to }) => ({
                          property,
                          from,
                          to,
                        })),
                      }
                    : {}),
                },
        ),
      }),
    ),
  };
}

export const visualLabels = {
  inspect: "Потрібна перевірка",
  changed: "Змінено вигляд",
  same: "Без видимих змін",
  unstable: "Нестабільні кадри",
  incomplete: "Неповна перевірка",
};
export const visualChecks = {
  overlap: [
    "Накладання елементів",
    "Перевір обидві дії в зоні перетину мишею, дотиком і з клавіатури.",
  ],
  clipped: [
    "Можливе обрізання",
    "Перевір, чи видно весь текст після переносу рядків. Звір висоту й overflow.",
  ],
  absent: [
    "Елемент не знайдено",
    "Перевір перейменування та видимість елемента. Відтвори дію на обох версіях.",
  ],
  outside: [
    "За межами екрана",
    "Перевір межі елемента й доступність дії без прокручування вбік.",
  ],
  image: [
    "Помилка зображення",
    "Звір шлях і доступність ресурсу в обох збірках.",
  ],
  scroll: [
    "Горизонтальне переповнення",
    "Знайди контейнер, що розширює сторінку за межі вікна.",
  ],
  style: [
    "Зміна стилів",
    "Звір обчислені стилі, переноси й відступи з очікуваним дизайном.",
  ],
};
export function visualMarkdown(report) {
  const data = validateEvidence(report);
  if (!data) return "";
  return [
    "### Visual Intelligence · `" + data.route + "`",
    ...data.profiles.map(
      (p) =>
        "- " +
        p.width +
        " px · " +
        visualLabels[p.status] +
        (["unstable", "incomplete"].includes(p.status)
          ? " · без висновку"
          : " · змінених пікселів " +
            p.changed +
            (p.total
              ? " · ознак " +
                p.total +
                " (" +
                [...new Set(p.issues.map((i) => visualChecks[i.type][0]))].join(
                  ", ",
                ) +
                ")"
              : "")),
    ),
    "Ознаки потребують ручної перевірки. Доступність дій автоматично не підтверджено.",
  ].join("\n");
}
