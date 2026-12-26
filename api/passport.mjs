import { shareRoute } from "../server/routes.mjs";
import { privateStore } from "../server/private-store.mjs";

const origin = "https://rehabpass.vercel.app";
const store = privateStore();

export default async function handler(req, res) {
  if (req.headers.host !== new URL(origin).host) {
    res.writeHead(404, { "Cache-Control": "no-store" }).end();
    return;
  }
  const url = new URL(req.url, origin);
  req.url = url.pathname === "/api/passport" ? "/" + url.searchParams.get("route") : url.pathname;
  if (!await shareRoute(req, res, store, origin, origin))
    res.writeHead(404, { "Cache-Control": "no-store" }).end();
}
