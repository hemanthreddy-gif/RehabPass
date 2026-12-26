import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shareStore } from "../phase3/store.mjs";

// Each private object contains the same encrypted-share state used by the desktop
// service. The first byte selects one of 256 slots. The full random ID is checked by SQLite.
const slot = id => "shares/v1/" + Buffer.from(id, "base64url")[0].toString(16).padStart(2, "0");
const options = { access: "private", addRandomSuffix: false, ttlDays: 1 };

export function privateStore(storage = { get, put, del }, now = Date.now) {
  async function attempt(action, args) {
    const creating = action === "create";
    const directory = await mkdtemp(join(tmpdir(), "rehabpass-"));
    const file = join(directory, "share.sqlite");
    let db;
    try {
      let path, previous, result;
      if (creating) {
        db = shareStore(file, now);
        result = db.create(...args);
        if (result.status !== 201) return result;
        path = slot(result.body.id);
      } else {
        path = slot(args[0]);
      }
      previous = await storage.get(path, { access: "private", useCache: false });
      if (creating && previous) {
        // An occupied slot can belong to a live share. Never replace it.
        await previous.stream.cancel();
        return { retry: true };
      }
      if (!creating) {
        if (!previous) return { status: 404 };
        await writeFile(file, Buffer.from(await new Response(previous.stream).arrayBuffer()), { mode: 0o600 });
        db = shareStore(file, now);
        result = db[action](...args);
        if (!db.hasLiveShares()) {
          await storage.del(path, { ifMatch: previous.blob.etag });
          return result;
        }
        if (![200, 201, 401].includes(result.status)) return result;
      }
      db.close();
      db = undefined;
      await storage.put(path, await readFile(file), {
        ...options,
        ...(previous ? { ifMatch: previous.blob.etag } : { allowOverwrite: false }),
      });
      // A file ticket or remaining-attempt count is reported only after the write commits.
      return result;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError || (creating && /already exists/i.test(error.message)))
        return { retry: true };
      throw error;
    } finally {
      db?.close();
      await rm(directory, { recursive: true, force: true });
    }
  }

  async function run(action, args) {
    for (let i = 0; i < 8; i++) {
      const result = await attempt(action, args);
      if (!result.retry) return result;
    }
    return { status: 429 };
  }
  return Object.fromEntries(["create", "publish", "manifest", "file", "revoke"]
    .map(action => [action, (...args) => run(action, args)]));
}
