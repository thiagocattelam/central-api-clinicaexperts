import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

test("migrations são só de UP, em SQL", async () => {
  const pasta = path.join(import.meta.dirname, "..", "infra", "migrations");
  for (const nome of await readdir(pasta)) {
    assert.match(nome, /^\d+_[\w-]+\.sql$/);
    assert.doesNotMatch(await readFile(path.join(pasta, nome), "utf8"), /^\s*--[\s-]*down\s+migration/im, nome);
  }
});
