import { issuer } from "./config.mjs";

export async function search(client, kind, id, signal) {
  const resources = new Map(),
    visited = new Set();
  let url =
    issuer + "/" + kind + "?patient=" + encodeURIComponent(id) + "&_count=250";
  let excluded = 0,
    duplicates = 0,
    total;
  const counts = (state) => ({
    state,
    count: resources.size,
    pages: visited.size,
    excluded,
    duplicates,
  });
  while (url) {
    if (visited.has(url) || visited.size >= 50)
      return { ...counts("partial"), resources };
    visited.add(url);
    let page;
    try {
      page = await client.request({ url, redirect: "error", signal });
    } catch (e) {
      if (signal?.aborted) throw e;
      const failure =
        e.statusCode === 401
          ? "expired"
          : e.statusCode === 403
            ? "denied"
            : "unavailable";
      return {
        ...counts(
          resources.size && failure !== "expired" ? "partial" : failure,
        ),
        resources,
      };
    }
    if (signal?.aborted) throw new Error("Session ended");
    if (page.resourceType !== "Bundle" || page.type !== "searchset")
      return { ...counts("invalid"), resources };
    total ??= page.total;
    for (const entry of page.entry || []) {
      const r = entry.resource;
      const ref = (
        ["Immunization", "AllergyIntolerance"].includes(kind)
          ? r?.patient
          : r?.subject
      )?.reference;
      if (
        r?.resourceType !== kind ||
        !r.id ||
        (entry.search?.mode && entry.search.mode !== "match") ||
        !["Patient/" + id, issuer + "/Patient/" + id].includes(ref)
      ) {
        excluded++;
        continue;
      }
      if (resources.has(r.id)) duplicates++;
      resources.set(r.id, r);
    }
    const next = page.link?.find((link) => link.relation === "next");
    if (!next) break;
    let link;
    try {
      link = new URL(next.url, url);
    } catch {
      return { ...counts("partial"), resources };
    }
    if (
      !next.url ||
      link.username ||
      link.password ||
      link.hash ||
      !(
        link.origin + link.pathname === issuer ||
        link.href.startsWith(issuer + "/")
      )
    )
      return { ...counts("partial"), resources };
    url = link.href;
  }
  const partial = excluded || (total !== undefined && resources.size !== total);
  return { ...counts(partial ? "partial" : "complete"), resources };
}
