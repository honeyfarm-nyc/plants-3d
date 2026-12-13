import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { detailPair } from "../apps/cli/detail-pair.js";

test("same seeded birch produces pinned full and distant GLBs", async t => {
  const root = await mkdtemp(join(tmpdir(), "plant-pair-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "pair");
  const pair = await detailPair("silver-birch", folder);
  assert.ok(pair.levels[1].triangles < pair.levels[0].triangles);
  for (const level of pair.levels) {
    const data = await readFile(join(folder, level.file));
    assert.equal(data.toString("ascii", 0, 4), "glTF");
    assert.equal(createHash("sha256").update(data).digest("hex"), level.sha256);
  }
  await assert.rejects(detailPair("silver-birch", folder), { code: "EEXIST" });
});
