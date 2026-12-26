import assert from "node:assert/strict";
import { test } from "node:test";
import { BlobNotFoundError, BlobPreconditionFailedError } from "@vercel/blob";
import { CompactEncrypt } from "jose";
import { privateStore } from "../server/private-store.mjs";

// Exercise simultaneous function instances against one versioned private object.
function versionedStorage() {
  const objects = new Map();
  let revision = 0;
  return {
    async head(path) {
      if (!objects.has(path)) throw new BlobNotFoundError();
      return { etag: objects.get(path).etag };
    },
    async get(path, options) {
      assert.equal(options.useCache, false);
      const object = objects.get(path);
      return object && { stream: new Response(object.bytes).body, blob: { etag: object.etag } };
    },
    async put(path, bytes, options) {
      assert.equal(options.access, "private");
      assert.equal(options.ttlDays, 1);
      if (objects.get(path)?.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      objects.set(path, { bytes, etag: String(++revision) });
    },
    async del(path, options) {
      if (objects.get(path)?.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      objects.delete(path);
    },
  };
}

test("independent functions consume one ticket once and maintain one passcode attempt count", async () => {
  const storage = versionedStorage();
  const a = privateStore(storage), b = privateStore(storage);
  const { id, pin, owner } = (await a.create(900)).body;
  const cipher = await new CompactEncrypt(new TextEncoder().encode("storage check"))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" }).encrypt(crypto.getRandomValues(new Uint8Array(32)));
  assert.equal((await a.publish(id, owner, cipher)).status, 201);
  const location = (await b.manifest(id, pin, "https://example.invalid")).body.files[0].location;
  const ticket = location.split("/").pop();
  const files = await Promise.all([a.file(id, ticket), b.file(id, ticket)]);
  assert.deepEqual(files.map(f => f.status).sort(), [200, 404]);
  assert.equal(files.find(f => f.status === 200).body, cipher);
  const failures = await Promise.all(Array.from({ length: 5 }, () => b.manifest(id, "wrong", "https://example.invalid")));
  assert.deepEqual(failures.map(f => f.body.remainingAttempts).sort(), [0, 1, 2, 3, 4]);
  assert.equal((await a.manifest(id, pin, "https://example.invalid")).status, 404);
});
