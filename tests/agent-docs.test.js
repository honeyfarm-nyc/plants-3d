import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = join(root, "apps/cli/main.js");
const examples = join(root, "examples/specs");
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("every example spec generates successfully", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-examples-"));
  try {
    const files = readdirSync(examples).filter(name => name.endsWith(".json"));
    assert.ok(files.length >= 5);
    for (const name of files) {
      copyFileSync(join(examples, name), join(folder, name));
      const result = run(["generate", "--spec", join(folder, name), "--backend", "js", "--json"]);
      assert.equal(result.status, 0, name + ": " + result.stdout + result.stderr);
      assert.equal(JSON.parse(result.stdout).ok, true, name);
    }
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("commands and flags named in the agent docs exist", () => {
  const info = JSON.parse(run(["describe"]).stdout);
  const help = run(["--help"]).stdout;
  const known = new Set(help.match(/--[a-z][a-z-]*/g));
  for (const text of [JSON.stringify(info)]) for (const flag of text.match(/--[a-z][a-z-]*/g)) known.add(flag);
  for (const doc of ["docs/agents-guide.md", "llms.txt"]) {
    const text = readFileSync(join(root, doc), "utf8");
    for (const flag of new Set(text.match(/(?<![\w-])--[a-z][a-z-]*/g))) assert.ok(known.has(flag), doc + " mentions unknown " + flag);
    for (const [, command] of text.matchAll(/main\.js (\w+)/g)) assert.ok(info.commands[command], doc + " mentions unknown command " + command);
    for (const code of text.match(/\b[A-Z]+_[A-Z_]+\b/g) ?? []) assert.ok(info.errorCodes.includes(code), doc + " mentions unknown error " + code);
  }
});
