// Every relative ES module import in the UI must resolve to a real
// local file and a real export. A missing export kills the whole
// module graph, leaving the window drawn but dead.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const jsDir = join(root, "ui", "js");
const files = [
  ...readdirSync(jsDir).filter((f) => f.endsWith(".js")).map((f) => join(jsDir, f)),
  join(root, "ui", "icons.js"),
];

function exportsOf(text) {
  const names = new Set();
  for (const m of text.matchAll(/export\s+(?:const|let|var|function|class|async\s+function)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.add(name);
    }
  }
  if (/export\s+default/.test(text)) names.add("default");
  return names;
}

const cache = new Map();
function exportsFor(path) {
  if (!cache.has(path)) cache.set(path, exportsOf(readFileSync(path, "utf8")));
  return cache.get(path);
}

let named = 0;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const spec = m[2];
    if (!spec.startsWith(".")) continue;
    const target = resolve(dirname(file), spec);
    assert.ok(existsSync(target), `${file}: missing module ${spec}`);
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (!name) continue;
      assert.ok(exportsFor(target).has(name), `${target}: no export ${name} (imported by ${file})`);
      named += 1;
    }
  }
  for (const m of text.matchAll(/import\s*["']([^"']+)["']/g)) {
    const spec = m[1];
    if (!spec.startsWith(".")) continue;
    assert.ok(existsSync(resolve(dirname(file), spec)), `${file}: missing module ${spec}`);
  }
}
console.log(`ok - ${named} named imports across ${files.length} UI modules resolve`);
