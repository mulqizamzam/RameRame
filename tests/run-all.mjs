// Runs every Node/Rust test gate in parallel, then prints each stage's
// captured output in a stable order. Any failure fails the whole run.
import { spawn } from "node:child_process";

const stages = [
  ["contracts", ["tests/contracts.mjs"]],
  ["parity", ["tests/parity.mjs"]],
  ["imports", ["tests/imports.mjs"]],
  ["config-flow", ["tests/config-flow.mjs"]],
  ["core", ["tests/rust-test.mjs", "src-tauri/core/mod.rs", "ramerame-core-tests"]],
  ["util", ["tests/rust-test.mjs", "src-tauri/src/util.rs", "ramerame-util-tests"]],
];

function run([name, args]) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", (error) => {
      resolve({ name, code: 1, out, err: err + String(error), ms: performance.now() - started });
    });
    child.on("close", (code) => {
      resolve({ name, code: code ?? 1, out, err, ms: performance.now() - started });
    });
  });
}

const results = await Promise.all(stages.map(run));
for (const result of results) {
  process.stdout.write(`# ${result.name} (${result.ms.toFixed(0)} ms)\n`);
  if (result.out) process.stdout.write(result.out.endsWith("\n") ? result.out : result.out + "\n");
  if (result.err) process.stderr.write(result.err.endsWith("\n") ? result.err : result.err + "\n");
}
const failed = results.filter((result) => result.code !== 0);
if (failed.length) {
  console.error(`FAIL - ${failed.map((result) => result.name).join(", ")}`);
  process.exit(1);
}
const slowest = Math.max(...results.map((result) => result.ms));
console.log(`ok - all ${results.length} test gates passed (slowest ${slowest.toFixed(0)} ms)`);
