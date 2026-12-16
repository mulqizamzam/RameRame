// Dependency-free lint gates for project invariants.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const jsDir = new URL("ui/js/", root);
const jsFiles = readdirSync(jsDir).filter((f) => f.endsWith(".js"));
let js = "";
for (const f of jsFiles) js += read("ui/js/" + f) + "\n";

assert.ok(!/\beval\s*\(/.test(js), "no eval in UI code");
assert.ok(!/new\s+Function\s*\(/.test(js), "no dynamic Function in UI code");
assert.ok(!/javascript:/i.test(js), "no javascript: URLs in UI code");
const SECRET_PATTERN = /(?:ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}/;
assert.ok(SECRET_PATTERN.test("ghp_" + "a".repeat(36)), "secret scanner sanity check");
const skipDirs = new Set([".git", "node_modules", "target", "dist"]);
const textExts = new Set([".js", ".mjs", ".cjs", ".rs", ".json", ".md", ".yml", ".yaml",
  ".toml", ".html", ".css", ".txt", ".lock", ".sh", ".ps1", ".bat", ".cmd", ".xml", ".svg", ".csv"]);
const rootPath = fileURLToPath(root);
function textFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) textFiles(join(dir, entry.name), out);
    } else if (entry.isFile() && textExts.has(extname(entry.name).toLowerCase())) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}
const scannedFiles = textFiles(rootPath);
for (const file of scannedFiles) {
  assert.ok(!SECRET_PATTERN.test(readFileSync(file, "utf8")),
    "secret-like token in tracked text: " + relative(rootPath, file));
}
const html = read("ui/index.html");
assert.ok(!/\son(click|change|load|error)\s*=/i.test(html), "no inline event handlers");

const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
assert.match(conf.app.security.csp, /object-src 'none'/, "CSP must block plugins");
assert.match(conf.app.security.csp, /script-src 'self'/, "CSP must block inline scripts");
const cap = JSON.parse(read("src-tauri/capabilities/default.json"));
assert.deepEqual(cap.webviews, ["ui"], "IPC capability must stay on the local UI webview");
assert.ok(!("remote" in cap), "no remote IPC capability");
const configRs = read("src-tauri/src/config.rs");
assert.match(configRs, /static CONFIG_IO_LOCK: Mutex<\(\)> = Mutex::new\(\(\)\);/,
  "config writes must share a mutex");
for (const fnName of ["save_snapshot", "write_lock_value"]) {
  const start = configRs.indexOf("pub fn " + fnName + "(");
  assert.ok(start >= 0, "config writer missing: " + fnName);
  const body = configRs.slice(start, configRs.indexOf("\n}", start) + 2);
  assert.match(body, /let _guard = lock_config\(\);/, fnName + " must serialize its read-modify-write");
}

const lock = JSON.parse(read("package-lock.json"));
assert.equal(lock.lockfileVersion, 3, "lockfile must stay readable by npm ci");
const workflows = read(".github/workflows/qa.yml") + read(".github/workflows/release.yml");
assert.ok(!/\bnpm install\b/.test(workflows), "CI must not resolve unlocked dependency versions");
assert.equal((workflows.match(/\bnpm ci\b/g) || []).length, 3, "every CI install must use npm ci");
for (const doc of ["docs/OPERATIONS.md", "docs/getting-started.en.md", "docs/getting-started.id.md",
  "docs/troubleshooting.en.md", "docs/troubleshooting.id.md"]) {
  const text = read(doc);
  assert.ok(!/no `package-lock\.json`|tidak ada `package-lock\.json`|package-lock\.json`? is absent/i.test(text),
    "docs must not claim the lockfile is missing: " + doc);
}

import { spawn } from "node:child_process";
const syntaxTargets = [...jsFiles.map((f) => "ui/js/" + f), "ui/icons.js",
  ...readdirSync(new URL("tests/", root)).filter((f) => f.endsWith(".mjs")).map((f) => "tests/" + f)];
// Each `node --check` is a fresh process (~40 ms); run them together so lint
// cost tracks the slowest file instead of the file count.
await Promise.all(syntaxTargets.map((target) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath,
    ["--check", new URL(target, root).pathname.replace(/^\/([A-Za-z]:)/, "$1")],
    { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.on("error", reject);
  child.on("close", (code) => {
    if (code === 0) resolve();
    else reject(new Error("syntax error in " + target + ": " + stderr));
  });
})));

console.log("ok - lint invariants (no eval, no inline handlers, CSP + capability, JS syntax, secret scan "
  + scannedFiles.length + " files)");
