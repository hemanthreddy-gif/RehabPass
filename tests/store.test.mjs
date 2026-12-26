import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { shareStore } from "../server/store.mjs";
import { CompactEncrypt } from "jose";
const base = "https://example.invalid";
test("restart retains shares, remaining attempts, outstanding tickets and revocation", async () => {
  const folder = await mkdtemp(join(tmpdir(), "rehabpass-store-")),
    file = join(folder, "db.sqlite");
  let clock = Date.now(),
    db = shareStore(file, () => clock);
  const restart = () => {
    db.close();
    db = shareStore(file, () => clock);
  };
  try {
    const { id, pin, owner } = db.create(3600).body;
    const cipher = await new CompactEncrypt(
      new TextEncoder().encode("Transport test"),
    )
      .setProtectedHeader({ alg: "dir", enc: "A256GCM", cty: "text/plain" })
      .encrypt(crypto.getRandomValues(new Uint8Array(32)));
    assert.equal(db.publish(id, "unrelated owner", cipher).status, 404);
    assert.equal(db.publish(id, owner, cipher).status, 201);
    assert.equal(db.publish(id, owner, cipher).status, 404);
    const first = db
      .manifest(id, pin, base)
      .body.files[0].location.split("/")
      .pop();
    assert.equal(db.manifest(id, "invalid", base).body.remainingAttempts, 4);
    restart();
    assert.equal(db.file(id, first).body, cipher);
    assert.equal(db.file(id, first).status, 404);
    for (const left of [3, 2, 1, 0])
      assert.equal(
        db.manifest(id, "invalid", base).body.remainingAttempts,
        left,
      );
    assert.equal(db.manifest(id, pin, base).status, 404);
    const second = db.create(86400).body;
    db.publish(second.id, second.owner, cipher);
    assert.equal(db.revoke(second.id, owner).status, 404);
    assert.equal(db.manifest(second.id, second.pin, base).status, 200);
    db.revoke(second.id, second.owner);
    restart();
    assert.equal(db.manifest(second.id, second.pin, base).status, 404);
    const last = db.create(900).body;
    db.publish(last.id, last.owner, cipher);
    clock += 901000;
    restart();
    assert.equal(db.manifest(last.id, last.pin, base).status, 404);
    assert.equal(db.create(86401).status, 400);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});
