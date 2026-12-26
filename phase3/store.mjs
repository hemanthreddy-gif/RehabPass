import { DatabaseSync } from "node:sqlite";
import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
const token = () => randomBytes(32).toString("base64url");
const digest = (v) => createHash("sha256").update(v).digest("hex");
const allowed = new Set([900, 3600, 86400]);
export const maxCiphertext = 4 * 1024 * 1024;
export function shareStore(filename, now = Date.now) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS shares(id TEXT PRIMARY KEY, owner TEXT NOT NULL, salt TEXT NOT NULL, pin BLOB NOT NULL, exp INTEGER NOT NULL, attempts INTEGER NOT NULL, ciphertext TEXT);
 CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, share TEXT NOT NULL REFERENCES shares(id) ON DELETE CASCADE, exp INTEGER NOT NULL);`);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const seconds = () => Math.floor(now() / 1000);
  function prune() {
    run("DELETE FROM tickets WHERE exp<=?", seconds());
    run("DELETE FROM shares WHERE exp<=?", seconds());
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      prune();
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const timer = setInterval(() => transaction(() => {}), 15000).unref();
  return {
    hasLiveShares() {
      return transaction(() => Boolean(get("SELECT 1 FROM shares LIMIT 1")));
    },
    create(ttl) {
      return transaction(() => {
        if (!allowed.has(ttl)) return { status: 400 };
        if (get("SELECT COUNT(*) AS n FROM shares").n >= 256)
          return { status: 429 };
        const id = token(),
          owner = token(),
          salt = token(),
          pin = String(randomInt(1000000)).padStart(6, "0"),
          exp = seconds() + ttl;
        run(
          "INSERT INTO shares VALUES(?,?,?,?,?,5,NULL)",
          id,
          digest(owner),
          salt,
          scryptSync(pin, salt, 32),
          exp,
        );
        return { status: 201, body: { id, owner, pin, exp } };
      });
    },
    publish(id, owner, ciphertext) {
      return transaction(() => {
        if (
          typeof ciphertext !== "string" ||
          ciphertext.length > maxCiphertext ||
          !/^[-\w]+\.\.[-\w]+\.[-\w]+\.[-\w]+$/.test(ciphertext)
        )
          return { status: 400 };
        const changed = run(
          "UPDATE shares SET ciphertext=? WHERE id=? AND owner=? AND ciphertext IS NULL",
          ciphertext,
          id,
          digest(owner),
        ).changes;
        return { status: changed ? 201 : 404 };
      });
    },
    manifest(id, pin, base) {
      return transaction(() => {
        const s = get(
          "SELECT * FROM shares WHERE id=? AND ciphertext IS NOT NULL",
          id,
        );
        if (!s) return { status: 404 };
        if (
          typeof pin !== "string" ||
          pin.length !== 6 ||
          !timingSafeEqual(scryptSync(pin, s.salt, 32), s.pin)
        ) {
          const remainingAttempts = s.attempts - 1;
          if (remainingAttempts)
            run(
              "UPDATE shares SET attempts=? WHERE id=?",
              remainingAttempts,
              id,
            );
          else run("DELETE FROM shares WHERE id=?", id);
          return { status: 401, body: { remainingAttempts } };
        }
        const code = token();
        run(
          "INSERT INTO tickets VALUES(?,?,?)",
          digest(code),
          id,
          Math.min(s.exp, seconds() + 60),
        );
        return {
          status: 200,
          body: {
            status: "finalized",
            files: [
              {
                contentType: "application/fhir+json",
                location: base + "/f/" + id + "/" + code,
              },
            ],
          },
        };
      });
    },
    file(id, ticket) {
      return transaction(() => {
        const consumed = run(
          "DELETE FROM tickets WHERE id=? AND share=?",
          digest(ticket),
          id,
        ).changes;
        if (!consumed) return { status: 404 };
        return {
          status: 200,
          type: "application/jose",
          body: get("SELECT ciphertext FROM shares WHERE id=?", id).ciphertext,
        };
      });
    },
    revoke(id, owner) {
      return transaction(() => ({
        status: run(
          "DELETE FROM shares WHERE id=? AND owner=?",
          id,
          digest(owner),
        ).changes
          ? 200
          : 404,
      }));
    },
    close() {
      clearInterval(timer);
      db.close();
    },
  };
}
