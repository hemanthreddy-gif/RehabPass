import https from "node:https";
import { createHash, X509Certificate, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import selfsigned from "selfsigned";
import { build } from "esbuild";
import { origin } from "./config.mjs";

const id = () => randomBytes(32).toString("base64url");
const digest = s => createHash("sha256").update(s).digest();
const page = (title, body, script) => '<!doctype html><html lang="en"><meta charset="utf-8"><title>' +
  title + '</title><main><h1>' + title + '</h1>' + body + '<p id="status" role="status"></p></main><script src="/' +
  script + '.js"></script></html>';
const pages = {
  "/launch.html": page("RehabPass feasibility check", '<button id="start">Sign in as a synthetic patient</button>', "patient"),
  "/index.html": page("Authorized record inventory", '<pre id="inventory"></pre><section hidden id="share"><h2>Share one dated sandbox reading</h2><pre id="preview"></pre><button id="issue">Encrypt and share this selection</button><div hidden id="issued"><p>Send the passcode separately. This local link expires in 15 minutes.</p><output id="pin"></output><p><a id="link">Recipient link</a></p><canvas id="qr" aria-label="Recipient link QR code"></canvas><p><button id="revoke">Revoke share</button></p></div></section>', "patient"),
  "/viewer": page("Recipient copy", '<form><label>Separate passcode <input type="password" required id="passcode"></label><button>Open summary</button></form><pre id="result"></pre>', "viewer")
};

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65000) throw Error("size");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

export async function start({ now = Date.now } = {}) {
  const assets = new Map();
  for (const name of ["patient", "viewer"]) {
    const out = await build({ entryPoints: ["phase1/" + name + ".mjs"], bundle: true, write: false, logLevel: "silent" });
    assets.set("/" + name + ".js", out.outputFiles[0].text);
  }
  const cert = await selfsigned.generate([{ name: "commonName", value: "localhost" }], {
    keyType: "ec", algorithm: "sha256", extensions: [{ name: "subjectAltName", altNames: [{ type: 7, ip: "127.0.0.1" }] }]
  });
  const spki = digest(new X509Certificate(cert.cert).publicKey.export({ format: "der", type: "spki" })).toString("base64");
  const shares = new Map();
  const purge = () => { for (const [key, s] of shares) if (s.exp * 1000 <= now()) shares.delete(key); };
  const timer = setInterval(purge, 10000).unref();
  const server = https.createServer({ key: cert.private, cert: cert.cert }, async (req, res) => {
    const path = req.url.split("?")[0];
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'" +
      (path === "/viewer" ? "" : " https://launch.smarthealthit.org") + "; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'");
    const send = (status, data = {}, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(typeof data === "string" ? data : JSON.stringify(data));
    };
    try {
      if (req.headers.host !== new URL(origin).host) return send(400);
      if (req.method === "GET" && Object.hasOwn(pages, path)) return send(200, pages[path], "text/html; charset=utf-8");
      if (req.method === "GET" && assets.has(path)) return send(200, assets.get(path), "text/javascript");
      if (req.method === "POST" && req.headers.origin !== origin) return send(403);
      purge();
      if (path === "/issue" && req.method === "POST") {
        const { ciphertext } = await body(req);
        if (typeof ciphertext !== "string" || !/^[\w-]+\.\.[\w-]+\.[\w-]+\.[\w-]+$/.test(ciphertext)) return send(400);
        const manifest = id(), owner = id(), pin = String(randomInt(1000000)).padStart(6, "0");
        const exp = Math.floor(now() / 1000) + 900;
        shares.set(manifest, { ciphertext, owner: digest(owner), pin: digest(pin), exp, remaining: 5, tickets: new Map() });
        return send(201, { url: origin + "/m/" + manifest, owner, pin, exp });
      }
      const [, action, key, ticket] = path.split("/");
      const s = shares.get(key);
      if (!s) return send(404);
      if (action === "m" && req.method === "POST") {
        const { recipient, passcode } = await body(req);
        // A concurrent revocation, lockout or expiry can occur while reading the body.
        purge();
        if (shares.get(key) !== s) return send(404);
        if (typeof recipient !== "string" || !recipient.trim()) return send(400);
        if (!timingSafeEqual(digest(String(passcode)), s.pin)) {
          if (--s.remaining === 0) shares.delete(key);
          return send(401, { remainingAttempts: s.remaining });
        }
        const token = id();
        s.tickets.set(token, now() + 60000);
        return send(200, { status: "finalized", files: [{ contentType: "application/fhir+json", location: origin + "/f/" + key + "/" + token }] });
      }
      if (action === "f" && req.method === "GET" && s.tickets.get(ticket) > now()) {
        s.tickets.delete(ticket);
        return send(200, s.ciphertext, "application/jose");
      }
      if (action === "revoke" && req.method === "POST") {
        if (!timingSafeEqual(digest(req.headers.authorization || ""), s.owner)) return send(403);
        shares.delete(key);
        return send(200);
      }
      return send(404);
    } catch { send(400); }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(47231, "127.0.0.1", resolve));
  return { spki, close: () => { clearInterval(timer); server.closeAllConnections(); return new Promise(r => server.close(r)); } };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await start();
  console.log("Local feasibility probe:", origin + "/launch.html");
}
