// Builds one Rust test binary with rustc and runs it, on every platform.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const [source, name] = process.argv.slice(2);
if (!source || !name) { console.error("usage: node tests/rust-test.mjs <source.rs> <binary-name>"); process.exit(2); }
const out = "src-tauri/target/" + name + (process.platform === "win32" ? ".exe" : "");
mkdirSync("src-tauri/target", { recursive: true });
const build = spawnSync("rustc", ["--test", source, "-o", out], { stdio: "inherit" });
if (build.status !== 0) process.exit(build.status === null ? 1 : build.status);
const run = spawnSync(out, [], { stdio: "inherit" });
process.exit(run.status === null ? 1 : run.status);
