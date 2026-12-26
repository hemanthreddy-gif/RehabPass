import { maxCiphertext } from "./store.mjs";
const segment = "([A-Za-z0-9_-]{43})";
const routes = new RegExp(
  "^/(m|f|publish|revoke)/" + segment + "(?:/" + segment + ")?$",
);
async function json(req) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw Error();
  // Vercel's Node request helper can supply an already parsed body.
  if (req.body !== undefined) {
    const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > maxCiphertext + 2048) throw Error();
    return JSON.parse(raw);
  }
  const parts = [];
  let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    if (bytes > maxCiphertext + 2048) throw Error();
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
export async function shareRoute(req, res, store, origin, recipientBase) {
  const path = req.url;
  if (path !== "/share/new" && !routes.test(path)) return false;
  const [, action, id, ticket] = path.match(routes) || [];
  const recipient = action === "m" || action === "f";
  const headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  };
  if (recipient)
    Object.assign(headers, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
  const send = ({ status, body = {}, type = "application/json" }) => {
    res.writeHead(status, { ...headers, "Content-Type": type });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
    return true;
  };
  try {
    if (recipient && req.method === "OPTIONS") return send({ status: 204 });
    if (!recipient && req.headers.origin !== origin)
      return send({ status: 403 });
    if (action === "f" && ticket && req.method === "GET")
      return send(await store.file(id, ticket));
    if (req.method !== "POST" || ticket) return send({ status: 405 });
    const owner = req.headers.authorization || "";
    if (action === "revoke") return send(await store.revoke(id, owner));
    const data = await json(req);
    if (path === "/share/new") {
      const result = await store.create(data.ttl);
      if (result.body) result.body.recipientBase = recipientBase;
      return send(result);
    }
    if (action === "publish")
      return send(await store.publish(id, owner, data.ciphertext));
    if (
      action === "m" &&
      typeof data.recipient === "string" &&
      data.recipient.trim()
    )
      return send(await store.manifest(id, data.passcode, recipientBase));
    return send({ status: 400 });
  } catch {
    return send({ status: 400 });
  }
}
