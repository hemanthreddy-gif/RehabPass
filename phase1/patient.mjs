import { authorize, completeLaunch, search } from "./smart.mjs";
import { CompactEncrypt, base64url } from "jose";
import QRCode from "qrcode";
import { issuer, kinds, origin } from "./config.mjs";

const el = id => document.getElementById(id);
const status = msg => { el("status").textContent = msg; };
const fail = () => status("Verification stopped. Start a fresh patient sign-in.");
if (el("start")) el("start").onclick = async () => { try { await authorize(); } catch { fail(); } };
function projectReading(r, id) {
  const coding = r.code.coding.filter(c => c.code && c.system).map(({ system, code, display }) => ({ system, code, display }));
  const { value, unit, system, code, comparator } = r.valueQuantity;
  return { resourceType: "Observation", id: r.id, status: r.status, code: { coding },
    subject: { reference: "Patient/" + id }, effectiveDateTime: r.effectiveDateTime, valueQuantity: { value, unit, system, code, comparator } };
}

async function prepareShare(patient, reading) {
  const snapshot = JSON.stringify({ resourceType: "Bundle", type: "collection", entry: [
    { fullUrl: issuer + "/Patient/" + patient.id, resource: { resourceType: "Patient", id: patient.id } },
    { fullUrl: issuer + "/Observation/" + reading.id, resource: projectReading(reading, patient.id) }
  ] }, null, 2);
  el("preview").textContent = snapshot;
  el("share").hidden = false;
  el("issue").onclick = async () => {
    el("issue").disabled = true;
    try {
      const key = crypto.getRandomValues(new Uint8Array(32));
      const ciphertext = await new CompactEncrypt(new TextEncoder().encode(snapshot))
        .setProtectedHeader({ alg: "dir", enc: "A256GCM", cty: "application/fhir+json" }).encrypt(key);
      const issued = await fetch("/issue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ciphertext }) });
      if (!issued.ok) throw Error();
      const { url, owner, pin, exp } = await issued.json();
      const payload = { url, key: base64url.encode(key), exp, flag: "P", label: "RehabPass selected reading" };
      const link = origin + "/viewer#shlink:/" + base64url.encode(JSON.stringify(payload));
      el("revoke").onclick = async () => {
        const revoked = await fetch(url.replace("/m/", "/revoke/"), { method: "POST", headers: { Authorization: owner } });
        if (!revoked.ok) return status("Revocation could not be confirmed.");
        el("issued").hidden = true;
        el("link").removeAttribute("href");
        el("pin").textContent = "";
        el("qr").width = 0;
        el("issue").disabled = false;
        status("Share revoked.");
      };
      await QRCode.toCanvas(el("qr"), link, { scale: 5 });
      el("pin").textContent = pin;
      el("link").href = link;
      el("issued").hidden = false;
    } catch { status("Could not finish sharing."); }
  };
}

async function complete() {
  const { client, patient, id, token } = await completeLaunch();
  const name = patient.name?.[0];
  const report = { id, name: name?.text || [...(name?.given || []), name?.family].filter(Boolean).join(" "),
    scope: token.scope ?? null, authEndpoint: client.state.authorizeUri, tokenEndpoint: client.state.tokenUri,
    inventory: { Patient: { state: "complete", count: 1 } } };
  let reading;
  for (const kind of kinds) {
    status("Checking " + kind);
    const { resources, ...result } = await search(client, kind, id);
    report.inventory[kind] = result;
    if (kind === "Observation" && result.state === "complete") {
      const list = [...resources.values()];
      const categorized = code => list.filter(r => r.category?.some(c => c.coding?.some(t => t.system === "http://terminology.hl7.org/CodeSystem/observation-category" && t.code === code))).length;
      report.observations = { vitalSigns: categorized("vital-signs"), laboratory: categorized("laboratory") };
      reading = list.find(r => r.status === "final" && r.effectiveDateTime && Number.isFinite(r.valueQuantity?.value) &&
        r.code?.coding?.some(c => c.system && c.code) && !r.modifierExtension && !r.valueQuantity.extension && !r.component?.length);
    }
  }
  el("inventory").textContent = JSON.stringify(report, null, 2);
  if (reading) await prepareShare(patient, reading);
  status("Inventory finished.");
}
if (el("inventory")) complete().catch(() => { sessionStorage.clear(); history.replaceState(null, "", "/index.html"); fail(); });

