import https from "node:https";
import { createHash, X509Certificate } from "node:crypto";
import { readFile, readdir, mkdir } from "node:fs/promises";
import { shareStore } from "./store.mjs";
import { shareRoute } from "./routes.mjs";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import selfsigned from "selfsigned";
import { origin } from "../src/smart/config.mjs";

export async function start({
  now = Date.now,
  dbPath = ":memory:",
  recipient,
} = {}) {
  const directory = new URL("../dist/", import.meta.url);
  if ((await readFile(new URL("release-origin.txt", directory), "utf8")) !== origin)
    throw Error("The build and service HTTPS origins differ. Rebuild for the intended address.");
  const html = await readFile(new URL("index.html", directory));
  const viewer = await readFile(new URL("viewer.html", directory));
  const assets = new Map();
  for (const name of await readdir(new URL("assets/", directory))) {
    assets.set(
      "/assets/" + name,
      await readFile(new URL("assets/" + name, directory)),
    );
  }
  const cert = await selfsigned.generate(
    [{ name: "commonName", value: "localhost" }],
    {
      keyType: "ec",
      algorithm: "sha256",
      extensions: [
        { name: "subjectAltName", altNames: [{ type: 7, ip: "127.0.0.1" }] },
      ],
    },
  );
  const spki = createHash("sha256")
    .update(
      new X509Certificate(cert.cert).publicKey.export({
        format: "der",
        type: "spki",
      }),
    )
    .digest("base64");
  const recipientBase = recipient?.origin || origin;
  if (
    !recipientBase.startsWith("https://") ||
    new URL(recipientBase).origin !== recipientBase ||
    recipientBase.length + 47 > 128
  )
    throw Error("Invalid recipient HTTPS origin");
  const store = shareStore(dbPath, now);
  const handler = (recipientOnly) => async (req, res) => {
    const expected = recipientOnly ? recipientBase : origin;
    if (req.headers.host !== new URL(expected).host) {
      res.writeHead(400);
      res.end();
      return;
    }
    if (recipientOnly && !/^\/(viewer$|assets\/|m\/|f\/)/.test(req.url)) {
      res.writeHead(404);
      res.end();
      return;
    }
    if (await shareRoute(req, res, store, origin, recipientBase)) return;
    const path = req.url.split("?")[0];
    const isPage = ["/", "/launch.html", "/index.html", "/viewer"].includes(
      path,
    );
    const data = path === "/viewer" ? viewer : isPage ? html : assets.get(path);
    const ok =
      req.method === "GET" &&
      req.headers.host === new URL(expected).host &&
      data;
    res.writeHead(ok ? 200 : 404, {
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'" +
        (path === "/viewer" ? "" : " https://launch.smarthealthit.org; frame-src https://patient-browser.smarthealthit.org") +
        "; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Type": isPage
        ? "text/html; charset=utf-8"
        : path.endsWith(".css")
          ? "text/css"
          : "application/javascript",
    });
    res.end(ok ? data : "");
  };
  const tls = { key: cert.private, cert: cert.cert };
  const listeners = [];
  async function listen(tlsOptions, only, host, port) {
    const srv = https.createServer(tlsOptions, handler(only));
    await new Promise((resolve, reject) =>
      srv.once("error", reject).listen(port, host, resolve),
    );
    listeners.push(srv);
  }
  const close = async () => {
    await Promise.all(
      listeners.map((s) => {
        s.closeAllConnections();
        return new Promise((resolve) => s.close(resolve));
      }),
    );
    store.close();
  };
  try {
    await listen(tls, false, "127.0.0.1", 47231);
    if (recipient)
      await listen(
        recipient.tls || tls,
        true,
        recipient.bind,
        Number(new URL(recipientBase).port || 443),
      );
  } catch (e) {
    await close();
    throw e;
  }
  return {
    spki,
    close,
  };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = new URL("../.rehabpass-data/", import.meta.url);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const recipient = process.env.REHABPASS_RECIPIENT_ORIGIN
    ? {
        origin: process.env.REHABPASS_RECIPIENT_ORIGIN,
        bind: process.env.REHABPASS_RECIPIENT_BIND,
        tls: {
          key: await readFile(process.env.REHABPASS_RECIPIENT_KEY),
          cert: await readFile(process.env.REHABPASS_RECIPIENT_CERT),
        },
      }
    : undefined;
  if (recipient && !recipient.bind)
    throw Error("Set the recipient bind address");
  await start({
    recipient,
    dbPath: fileURLToPath(new URL("shares.sqlite", folder)),
  });
  console.log("RehabPass is ready at " + origin + "/launch.html");
}
