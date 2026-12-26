import { compactDecrypt, base64url } from "jose";
import { origin } from "./config.mjs";

const fragment = location.hash;
history.replaceState(null, "", "/viewer");
window.addEventListener("hashchange", () => { if (location.hash) location.reload(); });
document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  const result = document.getElementById("result");
  const status = document.getElementById("status");
  result.textContent = "";
  try {
    if (!fragment.startsWith("#shlink:/")) throw Error();
    const p = JSON.parse(new TextDecoder().decode(base64url.decode(fragment.slice(9))));
    if (p.flag !== "P" || !p.url.startsWith(origin + "/m/") || new URL(p.url).origin !== origin) throw Error();
    const manifest = await fetch(p.url, { method: "POST", redirect: "error", credentials: "omit", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode: document.getElementById("passcode").value, recipient: "RehabPass feasibility recipient" }) });
    if (!manifest.ok) { status.textContent = "Manifest HTTP " + manifest.status; return; }
    const { files } = await manifest.json();
    if (files.length !== 1 || files[0].contentType !== "application/fhir+json" || !files[0].location.startsWith(origin + "/f/")) throw Error();
    const file = await fetch(files[0].location, { redirect: "error", credentials: "omit" });
    if (!file.ok || file.headers.get("content-type") !== "application/jose") throw Error();
    const { plaintext, protectedHeader } = await compactDecrypt(await file.text(), base64url.decode(p.key),
      { keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] });
    if (protectedHeader.cty !== files[0].contentType) throw Error();
    result.textContent = new TextDecoder().decode(plaintext);
    status.textContent = "Opened selected summary.";
  } catch { status.textContent = "Unable to verify or open summary."; }
};
