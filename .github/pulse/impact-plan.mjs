import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve, posix } from "node:path";
import { routeName, sha } from "./public/pr-report.js";

const source = /\.[cm]?[jt]sx?$/;
const extensions = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
];
const safePath = /^[a-zA-Z0-9_./@+-]{1,180}$/;
function git(cwd, args, input) {
  return execFileSync("git", args, {
    cwd,
    input,
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15000,
    stdio: ["pipe", "pipe", "pipe"],
  });
}
// Read committed blobs, including in shallow independent checkouts. Never import site code.
export function snapshot(cwd, ref) {
  if (!sha.test(ref)) throw Error("Invalid revision");
  const files = new Map(),
    blobs = [];
  let size = 0;
  for (const entry of git(cwd, ["ls-tree", "-rlz", ref])
    .toString()
    .split("\0")
    .filter(Boolean)) {
    const tab = entry.indexOf("\t"),
      name = entry.slice(tab + 1);
    const [mode, type, oid, length] = entry.slice(0, tab).trim().split(/\s+/);
    if (type !== "blob" || mode === "120000" || files.has(name))
      throw Error("Unsupported tree");
    files.set(name, { oid: mode + oid });
    if (
      source.test(name) ||
      ["tsconfig.json", "jsconfig.json"].includes(name)
    ) {
      size += Number(length);
      if (size > 24000000 || Number(length) > 2000000 || blobs.length >= 5000)
        throw Error("Source limit");
      blobs.push({ name, oid });
    }
  }
  if (blobs.length) {
    const content = git(
      cwd,
      ["cat-file", "--batch"],
      blobs.map((b) => b.oid + "\n").join(""),
    );
    let offset = 0;
    for (const { name, oid } of blobs) {
      const end = content.indexOf(10, offset);
      const [id, type, len] = content.toString("utf8", offset, end).split(" ");
      if (id !== oid || type !== "blob" || !Number.isSafeInteger(+len))
        throw Error("Invalid blob");
      offset = end + 1;
      files.get(name).text = content.toString(
        "utf8",
        offset,
        offset + Number(len),
      );
      offset += Number(len) + 1;
    }
  }
  return files;
}

function dependencies(ts, file, text, files) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const edges = new Set();
  let unknown = tree.parseDiagnostics.length > 0;
  function add(value) {
    if (!value || !ts.isStringLiteralLike(value)) {
      unknown = true;
      return;
    }
    const spec = value.text.split("?")[0];
    if (!spec.startsWith(".") && !spec.startsWith("@/")) {
      if (spec.startsWith("/") || spec.startsWith("#") || spec.startsWith("~"))
        unknown = true;
      return;
    }
    const target = posix.normalize(
      spec.startsWith("@/")
        ? spec.slice(2)
        : posix.join(posix.dirname(file), spec),
    );
    const stem = target.replace(/\.[cm]?jsx?$/, "");
    const candidates = [
      target,
      ...extensions.flatMap((e) => [stem + e, target + "/index" + e]),
    ];
    const found = [...new Set(candidates.filter((x) => files.has(x)))];
    if (!found.length) unknown = true;
    for (const name of found) edges.add(name);
  }
  function visit(n) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      if (n.moduleSpecifier) add(n.moduleSpecifier);
    } else if (ts.isCallExpression(n)) {
      if (
        n.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(n.expression) && n.expression.text === "require")
      )
        add(n.arguments[0]);
      if (
        ts.isPropertyAccessExpression(n.expression) &&
        ["glob", "globEager", "context"].includes(n.expression.name.text)
      )
        unknown = true;
    } else if (ts.isImportEqualsDeclaration(n)) unknown = true;
    ts.forEachChild(n, visit);
  }
  visit(tree);
  return { edges, unknown };
}

// Compare literal tags in committed source. Never serialize URLs, attributes or code.
function literalTags(ts, file, text) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  if (tree.parseDiagnostics.length) return null;
  const tags = new Map();
  function visit(n) {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n.tagName.getText(tree);
      if (tag !== "script" && tag !== "link") return;
      const attrs = new Map();
      for (const attr of n.attributes.properties) {
        if (!ts.isJsxAttribute(attr)) return;
        const key = attr.name.getText(tree);
        if (attrs.has(key)) return;
        attrs.set(
          key,
          attr.initializer && ts.isStringLiteral(attr.initializer)
            ? attr.initializer.text
            : null,
        );
      }
      const js = tag === "script";
      if (
        js &&
        (attrs.has("async") ||
          attrs.has("defer") ||
          attrs.has("noModule") ||
          attrs.has("type"))
      )
        return;
      if (
        !js &&
        (attrs.get("rel") !== "stylesheet" ||
          attrs.has("disabled") ||
          attrs.has("media"))
      )
        return;
      const path = attrs.get(js ? "src" : "href")?.split(/[?#]/)[0];
      if (
        !path ||
        !/^\/[a-zA-Z0-9_.@+-][a-zA-Z0-9_./@+-]{0,347}$/.test(path) ||
        /\/(?:\.\.?)(?:\/|$)/.test(path)
      )
        return;
      const line =
        tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1;
      const kind = js ? "JS" : "CSS";
      tags.set(
        kind + path,
        tags.has(kind + path) ? null : { line, kind, path },
      );
    }
    ts.forEachChild(n, visit);
  }
  visit(tree);
  return tags;
}
function addedTags(ts, file, a, b) {
  if (!/\.[jt]sx$/.test(file)) return [];
  const before = literalTags(ts, file, a.get(file)?.text ?? "");
  const after = literalTags(ts, file, b.get(file).text);
  if (!before || !after) return [];
  return [...after]
    .filter(([key, tag]) => tag && !before.has(key))
    .map(([, tag]) => tag);
}

function trace(ts, files, routes, changed, revision, covered, candidates) {
  const root =
    files.has("app/layout.tsx") ||
    [...files.keys()].some((k) => k.startsWith("app/"))
      ? "app"
      : "src/app";
  const cache = new Map();
  return routes.map((path) => {
    const dirs = [root];
    for (const seg of path.split("/").filter(Boolean))
      dirs.push(dirs.at(-1) + "/" + seg);
    const entries = (stem) =>
      extensions
        .map((e) => stem + e)
        .filter((k) => source.test(k) && files.has(k));
    const pages = entries(dirs.at(-1) + "/page");
    if (pages.length !== 1) return { reason: "unsupported" };
    const roots = [
      ...pages,
      ...dirs.flatMap((d) =>
        ["layout", "template", "loading", "error", "not-found"].flatMap((k) =>
          entries(d + "/" + k),
        ),
      ),
    ];
    const queue = roots.map((k) => [k]),
      seen = new Set();
    let hit, uncertain;
    for (const chain of queue) {
      const file = chain.at(-1);
      if (seen.has(file)) continue;
      seen.add(file);
      if (changed.has(file)) {
        covered.add(file);
        if (
          !hit ||
          (candidates?.(file).length && !candidates(hit.chain.at(-1)).length)
        )
          hit = { reason: "dependency", revision, chain };
      }
      if (!source.test(file)) continue;
      if (!cache.has(file))
        cache.set(file, dependencies(ts, file, files.get(file).text, files));
      const { edges, unknown } = cache.get(file);
      if (unknown && !uncertain)
        uncertain = { reason: "dynamic", revision, chain };
      for (const edge of edges)
        if (!seen.has(edge)) queue.push([...chain, edge]);
    }
    return hit || uncertain;
  });
}

export function planRoutes({
  routes,
  mode = "observe",
  visual = "",
  base,
  head,
  compiler,
  sites,
}) {
  if (
    !Array.isArray(routes) ||
    !routes.length ||
    routes.length > 10 ||
    new Set(routes).size !== routes.length ||
    routes.some(
      (r) => typeof r !== "string" || !routeName.test(r) || r.length > 200,
    ) ||
    !["observe", "select"].includes(mode) ||
    (visual && !routes.includes(visual))
  )
    throw Error("Invalid Pulse plan settings");
  const fallback = (reason, changedCount = 0) => ({
    mode,
    changedCount,
    entries: routes.map((path) => ({ path, reason, selected: true })),
  });
  try {
    const a = base.files ?? snapshot(base.cwd, base.ref);
    const b = head.files ?? snapshot(head.cwd, head.ref);
    const changed = new Set(
      [...new Set([...a.keys(), ...b.keys()])].filter(
        (k) => a.get(k)?.oid !== b.get(k)?.oid,
      ),
    );
    if (!changed.size) return fallback("unchanged");
    // Still trace imported specs. Only unreferenced companion tests are exempt.
    const specs = new Set(
      [...changed].filter(
        (k) =>
          safePath.test(k) &&
          /^tests\/(?:unit|e2e)\/.+\.(?:spec|test)\.[jt]sx?$/.test(k),
      ),
    );
    if (specs.size === changed.size) return fallback("global", changed.size);
    if (
      [...changed].some(
        (k) =>
          !safePath.test(k) ||
          !/\.(?:[cm]?[jt]sx?|css|json)$/.test(k) ||
          (!specs.has(k) &&
            !/^(src\/)?(app|components|lib|hooks|data|styles)\//.test(k)),
      )
    )
      return fallback("global", changed.size);
    const ts =
      compiler ??
      createRequire(resolve(base.cwd, "package.json"))("typescript");
    for (const tree of [a, b]) {
      for (const config of ["tsconfig.json", "jsconfig.json"]) {
        if (!tree.has(config)) continue;
        const parsed = ts.parseConfigFileTextToJson(
          config,
          tree.get(config).text,
        );
        const options = parsed.config?.compilerOptions;
        if (
          parsed.error ||
          parsed.config?.extends ||
          options?.baseUrl ||
          Object.entries(options?.paths ?? {}).some(
            ([k, v]) =>
              k !== "@/*" || v.length !== 1 || !["./*", "*"].includes(v[0]),
          )
        )
          return fallback("unsupported", changed.size);
      }
    }
    const covered = new Set(specs);
    const left = trace(ts, a, routes, changed, "base", covered);
    const cache = new Map();
    const candidates = (file) => {
      if (!cache.has(file)) cache.set(file, addedTags(ts, file, a, b));
      return cache.get(file);
    };
    const right = trace(
      ts,
      b,
      routes,
      changed,
      "head",
      covered,
      sites && candidates,
    );
    const entries = routes.map((path, i) => {
      const options = [right[i], left[i]].filter(Boolean);
      const evidence =
        options.find((x) => x.reason === "dependency") || options[0];
      const reason =
        evidence?.reason ??
        (visual === path
          ? "visual"
          : covered.size !== changed.size
            ? "unmapped"
            : "unaffected");
      if (
        evidence?.chain?.some((k) => !safePath.test(k)) ||
        evidence?.chain?.length > 16
      )
        throw Error("Unsupported evidence");
      return {
        path,
        ...evidence,
        reason,
        selected: mode === "observe" || reason !== "unaffected",
      };
    });
    if (!entries.some((e) => e.selected))
      return fallback("unmapped", changed.size);
    if (sites)
      for (const e of entries)
        if (e.reason === "dependency" && e.revision === "head")
          sites.set(e.path, candidates(e.chain.at(-1)));
    return { mode, changedCount: changed.size, entries };
  } catch {
    return fallback("unavailable");
  }
}

// History may add coverage, never remove it. Keep original order on equal evidence.
function historyCounts(repo, history) {
  const counts = new Map();
  if (
    history?.version === 1 &&
    typeof history.repo === "string" &&
    history.repo.toLowerCase() === repo.toLowerCase() &&
    Array.isArray(history.routes) &&
    history.routes.length <= 600
  ) {
    for (const row of history.routes) {
      if (
        !row ||
        typeof row.path !== "string" ||
        !routeName.test(row.path) ||
        row.path.length > 200 ||
        counts.has(row.path) ||
        !Number.isInteger(row.prs) ||
        row.prs < 1 ||
        row.prs > 60
      ) {
        return null;
      }
      counts.set(row.path, row.prs);
    }
    return counts;
  }
  return null;
}

export function planWithHistory(graph, repo, manual, raw) {
  let summary;
  try {
    summary = JSON.parse(raw);
  } catch {
    /* Missing output on first install or failed job. */
  }
  const automatic = historyCounts(repo, summary);
  const valid =
    automatic &&
    Number.isInteger(summary.accepted) &&
    summary.accepted > 0 &&
    Number.isInteger(summary.skipped) &&
    summary.skipped >= 0 &&
    summary.accepted + summary.skipped <= 12 &&
    [...automatic.values()].every((n) => n <= summary.accepted);
  const snapshot = historyCounts(repo, manual);
  const routes = [];
  for (const { path } of graph.entries) {
    const prs = Math.max(
      snapshot?.get(path) ?? 0,
      valid ? (automatic.get(path) ?? 0) : 0,
    );
    if (prs) routes.push({ path, prs });
  }
  const safe =
    valid && !summary.skipped
      ? graph
      : {
          ...graph,
          mode: "observe",
          entries: graph.entries.map((e) => ({ ...e, selected: true })),
        };
  return prioritize(safe, repo, { version: 1, repo, routes });
}

export function prioritize(plan, repo, history) {
  const counts = historyCounts(repo, history) ?? new Map();
  const entries = plan.entries.map((entry) => {
    const prior = counts.get(entry.path);
    if (!prior) return entry;
    const promote = entry.reason === "unaffected" && prior >= 2;
    return {
      ...entry,
      prior,
      ...(promote ? { reason: "history", selected: true } : {}),
    };
  });
  const rank = (e) =>
    !e.selected
      ? 0
      : e.reason === "dependency"
        ? 4
        : e.reason === "dynamic"
          ? 3
          : e.reason === "unaffected"
            ? 1
            : 2;
  entries.sort((a, b) => rank(b) - rank(a) || (b.prior ?? 0) - (a.prior ?? 0));
  return { ...plan, entries };
}

export function baseHistory(cwd, ref) {
  if (!sha.test(ref)) return null;
  try {
    const blob = execFileSync(
      "git",
      ["show", ref + ":.github/pulse/route-history.json"],
      {
        cwd,
        timeout: 5000,
        maxBuffer: 256 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    return JSON.parse(blob);
  } catch {
    return null;
  }
}
