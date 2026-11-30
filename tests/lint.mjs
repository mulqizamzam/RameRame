// Dependency-free lint gates for project invariants.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const jsDir = new URL("ui/js/", root);
const jsFiles = readdirSync(jsDir).filter((f) => f.endsWith(".js"));
let js = "";
for (const f of jsFiles) js += read("ui/js/" + f) + "\n";

assert.ok(!/\beval\s*\(/.test(js), "no eval in UI code");
assert.ok(!/new\s+Function\s*\(/.test(js), "no dynamic Function in UI code");
assert.ok(!/javascript:/i.test(js), "no javascript: URLs in UI code");
assert.ok(!/ghp_[A-Za-z0-9]{20,}/.test(js + read("README.md")), "no GitHub PAT in tracked text");
const html = read("ui/index.html");
assert.ok(!/\son(click|change|load|error)\s*=/i.test(html), "no inline event handlers");

const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
assert.match(conf.app.security.csp, /object-src 'none'/, "CSP must block plugins");
assert.match(conf.app.security.csp, /script-src 'self'/, "CSP must block inline scripts");
const cap = JSON.parse(read("src-tauri/capabilities/default.json"));
assert.deepEqual(cap.webviews, ["ui"], "IPC capability must stay on the local UI webview");
assert.ok(!("remote" in cap), "no remote IPC capability");

import { spawnSync } from "node:child_process";
const syntaxTargets = [...jsFiles.map((f) => "ui/js/" + f), "ui/icons.js",
  ...readdirSync(new URL("tests/", root)).filter((f) => f.endsWith(".mjs")).map((f) => "tests/" + f)];
for (const target of syntaxTargets) {
  const res = spawnSync(process.execPath, ["--check", new URL(target, root).pathname.replace(/^\/([A-Za-z]:)/, "$1")], { encoding: "utf8" });
  assert.equal(res.status, 0, "syntax error in " + target + ": " + (res.stderr || ""));
}

console.log("ok - lint invariants (no eval, no inline handlers, CSP + capability, JS syntax)");
