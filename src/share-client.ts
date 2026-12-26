import { base64url, compactDecrypt, CompactEncrypt } from "jose";
import { readDocument, type Document } from "./share-document";
import QRCode from "qrcode";
const media = "application/fhir+json";
const ttlOptions = [900, 3600, 86400];
const slug = "[A-Za-z0-9_-]{43}";
export type ManagedShare = {
  id: string;
  owner: string;
  pin: string;
  exp: number;
  created: string;
  link: string;
  qr: string;
  categories: string[];
  revoked: boolean;
};
type Payload = {
  v: 1;
  url: string;
  key: string;
  exp: number;
  flag: "P";
  label: string;
};
const headerBinding = (p: Payload) =>
  JSON.stringify([p.v, p.url, p.exp, p.flag, p.label]);
async function post(path: string, body: unknown, owner?: string) {
  return fetch(path, {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(owner ? { Authorization: owner } : {}),
    },
    body: JSON.stringify(body),
  });
}
export async function revokeShare(s: Pick<ManagedShare, "id" | "owner">) {
  const res = await post("/revoke/" + s.id, {}, s.owner);
  if (!res.ok && res.status !== 404)
    throw Error("Revocation could not be confirmed.");
}
export async function issueShare(
  doc: Document,
  ttl: number,
): Promise<ManagedShare> {
  if (!ttlOptions.includes(ttl)) throw Error("Choose a supported lifetime.");
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  if (bytes.length > 3000000)
    throw Error("The selection is too large. Choose fewer entries.");
  const issued = await post("/share/new", { ttl });
  if (!issued.ok) throw Error("Share service unavailable.");
  const { id, owner, pin, exp, recipientBase } = await issued.json();
  try {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const payload: Payload = {
      v: 1,
      url: recipientBase + "/m/" + id,
      key: base64url.encode(key),
      exp,
      flag: "P",
      label: "RehabPass passport",
    };
    const ciphertext = await new CompactEncrypt(bytes)
      .setProtectedHeader({
        alg: "dir",
        enc: "A256GCM",
        cty: media,
        rp: headerBinding(payload),
      })
      .encrypt(key);
    const link =
      recipientBase +
      "/viewer#shlink:/" +
      base64url.encode(JSON.stringify(payload));
    const qr = await QRCode.toDataURL(link, {
      width: 420,
      margin: 4,
      errorCorrectionLevel: "M",
    });
    const saved = await post("/publish/" + id, { ciphertext }, owner);
    if (!saved.ok) throw Error("Could not save the encrypted passport.");
    return {
      id,
      owner,
      pin,
      exp,
      link,
      qr,
      created: new Date().toISOString(),
      categories: [...new Set(readDocument(doc).rows.map((r) => r.source))],
      revoked: false,
    };
  } catch (e) {
    await revokeShare({ id, owner }).catch(() => {});
    throw e;
  }
}
export async function openShare(
  fragment: string,
  passcode: string,
): Promise<Document> {
  if (!fragment.startsWith("#shlink:/") || fragment.length > 2400)
    throw Error("Invalid passport link.");
  const p: Payload = JSON.parse(
    new TextDecoder().decode(base64url.decode(fragment.slice(9))),
  );
  const url = new URL(p.url),
    key = base64url.decode(p.key);
  if (
    p.v !== 1 ||
    p.flag !== "P" ||
    typeof p.label !== "string" ||
    !Number.isSafeInteger(p.exp) ||
    url.origin !== location.origin ||
    p.url !== url.origin + url.pathname ||
    !new RegExp("^/m/" + slug + "$").test(url.pathname) ||
    key.length !== 32
  )
    throw Error("Invalid passport link.");
  const manifest = await post(p.url, {
    recipient: "RehabPass recipient",
    passcode,
  });
  if (manifest.status === 401) {
    const { remainingAttempts } = await manifest.json();
    throw Error(
      "Incorrect passcode. Attempts remaining: " +
        Number(remainingAttempts) +
        ".",
    );
  }
  if (manifest.status === 404)
    throw Error("This share has expired or been revoked.");
  if (!manifest.ok) throw Error("The share service is unavailable.");
  const { files } = await manifest.json();
  if (
    !Array.isArray(files) ||
    files.length !== 1 ||
    files[0].contentType !== media
  )
    throw Error("Invalid manifest.");
  const file = new URL(files[0].location),
    id = url.pathname.slice(3);
  if (
    file.origin !== location.origin ||
    files[0].location !== file.origin + file.pathname ||
    !new RegExp("^/f/" + id + "/" + slug + "$").test(file.pathname)
  )
    throw Error("Invalid file location.");
  const response = await fetch(file, {
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  if (
    !response.ok ||
    response.headers.get("Content-Type") !== "application/jose"
  )
    throw Error("The encrypted file is unavailable.");
  try {
    const { plaintext, protectedHeader } = await compactDecrypt(
      await response.text(),
      key,
      {
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
      },
    );
    if (
      protectedHeader.cty !== media ||
      protectedHeader.rp !== headerBinding(p)
    )
      throw Error();
    const doc = JSON.parse(new TextDecoder().decode(plaintext));
    readDocument(doc);
    return doc;
  } catch {
    throw Error("The passport could not be verified.");
  }
}
