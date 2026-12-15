import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import catalog from "../apps/desktop/catalog.cjs";
import { preferred, search } from "../src/catalog.js";

test("catalog discovery skips backups, normalizes names and resolves only installed IDs", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "plants-discover-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const env = { ProgramData: root, PLANTS_3D_CATALOG: path.join(root, "catalog") };
  assert.deepEqual(await catalog.discover(env), []);
  const dir = path.join(root, "catalog", "Trees");
  await fs.mkdir(dir, { recursive: true });
  for (const file of ["Populus alba HD.tpf", "Populus alba HD_~~.tpf", "Populus alba LD.TPF",
    "Red_Maple_tpf_170.tpf", ".eonicon.png"]) await fs.writeFile(path.join(dir,file), "example");
  const rows = await catalog.discover(env);
  assert.equal(rows.length, 3);
  assert.equal(search(rows, "trees alba", "LD").length, 1);
  const poplar = { scientificName: "Populus alba" };
  const item = preferred(rows, poplar);
  assert.equal(item.detail, "HD");
  assert.equal(preferred(rows, poplar, "LD").detail, "LD");
  assert.equal(preferred(rows, { name: "Maple" }), undefined);
  assert.equal(preferred(rows, { name: "red maple" }).name, "Red Maple");
  assert.deepEqual(await catalog.resolve(item.id, env), item);
  await assert.rejects(catalog.resolve("../asset.tpf", env));
  await fs.unlink(item.file);
  await assert.rejects(catalog.resolve(item.id, env));
});
