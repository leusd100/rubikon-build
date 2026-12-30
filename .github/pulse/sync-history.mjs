import { execFile, execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { promisify } from "node:util";
import {
  validateReport,
  repoName,
  analyzePR,
  cleanRegressions,
} from "./public/pr-report.js";

const execute = promisify(execFile);
async function read(endpoint, zip = false) {
  const { stdout } = await execute(
    "gh",
    ["api", "--hostname", "github.com", "--method", "GET", endpoint],
    { encoding: "buffer", timeout: 15000, maxBuffer: zip ? 512000 : 6000000 },
  );
  return zip ? stdout : JSON.parse(stdout);
}

// Read exactly one bounded member in memory. No paths from the archive touch disk.
export function unpackHistory(buffer) {
  if (buffer.length > 512000) throw Error("Large archive");
  const text = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      `
import io,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 if z.namelist()!=["pulse.json"] or z.getinfo("pulse.json").file_size>512000: sys.exit(1)
 sys.stdout.buffer.write(z.read("pulse.json"))
`,
    ],
    {
      input: buffer,
      timeout: 3000,
      maxBuffer: 512000,
      stdio: ["pipe", "pipe", "pipe"],
      env: { PATH: process.env.PATH },
    },
  );
  return JSON.parse(text);
}
const positive = (n) => Number.isSafeInteger(n) && n > 0;
export async function syncHistory(
  { repo, run },
  get = read,
  unpack = unpackHistory,
) {
  if (!repoName.test(repo) || !positive(run)) throw Error("Invalid CI context");
  const root = "repos/" + repo + "/actions";
  const same = (name) =>
    typeof name === "string" && name.toLowerCase() === repo.toLowerCase();
  const result = await get(
    root +
      "/workflows/pulse.yml/runs?event=pull_request&status=completed&per_page=60",
  );
  const cutoff = Date.now() - 7 * 86400000;
  const runs = result.workflow_runs
    .filter(
      (r) =>
        Date.parse(r.created_at) > cutoff &&
        positive(r.id) &&
        r.id < run &&
        r.event === "pull_request" &&
        r.status === "completed" &&
        r.path === ".github/workflows/pulse.yml" &&
        same(r.head_repository?.full_name) &&
        ["success", "failure"].includes(r.conclusion),
    )
    .sort((a, b) => b.id - a.id)
    .slice(0, 12);
  const routes = new Map();
  let accepted = 0,
    skipped = 0;
  async function collect(r) {
    try {
      if (!positive(r.run_attempt) || !Array.isArray(r.pull_requests))
        throw Error();
      const list = await get(
        root + "/runs/" + r.id + "/artifacts?per_page=100",
      );
      const artifact = list.artifacts.find(
        (a) => a.name === "pulse-" + r.id + "-" + r.run_attempt,
      );
      if (
        !artifact ||
        artifact.expired ||
        !positive(artifact.id) ||
        !positive(artifact.size_in_bytes) ||
        artifact.size_in_bytes > 512000
      )
        throw Error();
      const report = validateReport(
        await unpack(
          await get(root + "/artifacts/" + artifact.id + "/zip", true),
        ),
      );
      if (
        !same(report.repo) ||
        report.run !== r.id ||
        report.attempt !== r.run_attempt ||
        report.head !== r.head_sha
      )
        throw Error();
      const matches = (p) =>
        p.number === report.pr &&
        p.head?.sha === report.head &&
        p.base?.sha === report.base;
      // GitHub may omit the association after the PR branch is deleted.
      if (r.pull_requests.length) {
        if (!r.pull_requests.some(matches)) throw Error();
      } else {
        const pr = await get("repos/" + repo + "/pulls/" + report.pr);
        if (
          !matches(pr) ||
          !same(pr.head?.repo?.full_name) ||
          !same(pr.base?.repo?.full_name) ||
          pr.head.ref !== r.head_branch
        )
          throw Error();
      }
      const analysis = analyzePR(report);
      if (r.conclusion === "failure" && !analysis.gate?.failCI) throw Error();
      for (const row of cleanRegressions(report, analysis.rows)) {
        if (!routes.has(row.path)) routes.set(row.path, new Set());
        routes.get(row.path).add(report.pr);
      }
      accepted++;
    } catch {
      skipped++;
    }
  }
  for (let i = 0; i < runs.length; i += 3)
    await Promise.all(runs.slice(i, i + 3).map(collect));
  return {
    version: 1,
    repo,
    accepted,
    skipped,
    routes: Array.from(routes, ([path, prs]) => ({ path, prs: prs.size })).sort(
      (a, b) => a.path.localeCompare(b.path),
    ),
  };
}
if (import.meta.main) {
  const env = process.env;
  try {
    const summary = await syncHistory({
      repo: env.GITHUB_REPOSITORY,
      run: Number(env.GITHUB_RUN_ID),
    });
    appendFileSync(
      env.GITHUB_OUTPUT,
      "history=" + JSON.stringify(summary) + "\n",
    );
    console.log(
      "Pulse · прийнято звітів",
      summary.accepted,
      "· пропущено",
      summary.skipped,
    );
  } catch {
    console.log("Pulse · історія недоступна, повна перевірка");
  }
}
