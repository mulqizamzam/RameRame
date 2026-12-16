// Line coverage for the UI modules exercised by the Node test gates.
// Uses Node's built-in V8 coverage (NODE_V8_COVERAGE), no extra dependency.
// Lines are counted when V8 reports any executable range for them; a line is
// covered when the innermost range containing its first token ran at least once.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const gates = ["parity.mjs", "imports.mjs", "config-flow.mjs"];
const work = mkdtempSync(join(tmpdir(), "ramerame-cov-"));
const rangesByFile = new Map();

function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const target = join(dir, entry.name);
    if (entry.isDirectory()) { collect(target); continue; }
    if (!entry.name.endsWith(".json")) continue;
    const data = JSON.parse(readFileSync(target, "utf8"));
    for (const script of data.result || []) {
      const url = script.url || "";
      if (!url.startsWith("file:")) continue;
      const file = fileURLToPath(url.split("?")[0]);
      if (!file.startsWith(join(root, "ui", "js") + sep)) continue;
      const ranges = rangesByFile.get(file) || [];
      for (const fn of script.functions || []) for (const range of fn.ranges || []) ranges.push(range);
      rangesByFile.set(file, ranges);
    }
  }
}

try {
  for (const gate of gates) {
    const dir = join(work, gate.replace(".mjs", ""));
    mkdirSync(dir, { recursive: true });
    const result = spawnSync(process.execPath, [join(root, "tests", gate)], {
      env: { ...process.env, NODE_V8_COVERAGE: dir },
      stdio: "ignore",
    });
    if (result.status !== 0) {
      console.error(`coverage: ${gate} failed (exit ${result.status ?? 1})`);
      process.exit(result.status ?? 1);
    }
    collect(dir);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

let totalLines = 0;
let coveredLines = 0;
for (const [file, ranges] of [...rangesByFile].sort()) {
  const text = readFileSync(file, "utf8");
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  let total = 0;
  let covered = 0;
  for (let line = 0; line < starts.length; line++) {
    const start = starts[line];
    const end = line + 1 < starts.length ? starts[line + 1] - 1 : text.length;
    const source = text.slice(start, end);
    const trimmed = source.trim();
    if (!trimmed || trimmed.startsWith("//")) continue;
    const offset = start + (source.length - source.trimStart().length);
    let best = null;
    for (const range of ranges) {
      if (range.startOffset <= offset && offset < range.endOffset
        && (!best || range.endOffset - range.startOffset < best.endOffset - best.startOffset)) best = range;
    }
    if (!best) continue;
    total += 1;
    if (best.count > 0) covered += 1;
  }
  totalLines += total;
  coveredLines += covered;
  const pct = total ? (100 * covered / total).toFixed(1) : "0.0";
  console.log(`${relative(root, file).split(sep).join("/").padEnd(26)} ${String(covered).padStart(4)}/${String(total).padEnd(4)} ${pct.padStart(5)}%`);
}
const pct = totalLines ? (100 * coveredLines / totalLines).toFixed(1) : "0.0";
console.log(`${"TOTAL ui/js (Node gates)".padEnd(26)} ${String(coveredLines).padStart(4)}/${String(totalLines).padEnd(4)} ${pct.padStart(5)}%`);
