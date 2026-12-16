// Builds one Rust test binary with rustc and runs it, on every platform.
// Reuses the previous binary when the source and toolchain are unchanged so
// repeated `npm test` runs skip a rustc compile that already succeeded.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [source, name] = process.argv.slice(2);
if (!source || !name) { console.error("usage: node tests/rust-test.mjs <source.rs> <binary-name>"); process.exit(2); }
const out = "src-tauri/target/" + name + (process.platform === "win32" ? ".exe" : "");
const stampPath = out + ".stamp";
mkdirSync("src-tauri/target", { recursive: true });
const rustcVersion = spawnSync("rustc", ["--version"], { encoding: "utf8" });
if (rustcVersion.status !== 0) {
  console.error("rustc is required to run the Rust tests");
  process.exit(rustcVersion.status === null ? 1 : rustcVersion.status);
}
const stamp = createHash("sha256")
  .update(readFileSync(source))
  .update("\0" + rustcVersion.stdout.trim())
  .update("\0--test")
  .digest("hex");
const cached = existsSync(out) && existsSync(stampPath)
  && readFileSync(stampPath, "utf8").trim() === stamp;
if (!cached) {
  const build = spawnSync("rustc", ["--test", source, "-o", out], { stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status === null ? 1 : build.status);
  writeFileSync(stampPath, stamp + "\n");
}
const run = spawnSync(out, [], { stdio: "inherit" });
process.exit(run.status === null ? 1 : run.status);
