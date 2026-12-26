import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { start } from "./server.mjs";
import { candidates, clientId, issuer, kinds, origin, scope } from "./config.mjs";

let offset = 0, stage = "start", browser;
const server = await start({ now: () => Date.now() + offset });
const report = { started: new Date().toISOString(), issuer, clientId, redirectUri: origin + "/index.html", requestedScope: scope, patients: [] };

function monitor(page, id) {
  const seen = {};
  page.on("request", req => {
    const u = new URL(req.url()), q = u.searchParams;
    if (u.origin + u.pathname === issuer.replace(/\/fhir$/, "/auth/authorize") && q.get("response_type") === "code") {
      seen.s256 = q.get("code_challenge_method") === "S256" && !!q.get("code_challenge");
    }
    if (u.origin === origin && u.pathname === "/index.html") seen.callback = !!q.get("code") && !!q.get("state");
    if (u.pathname.endsWith("/auth/token") && req.method() === "POST") {
      const form = new URLSearchParams(req.postData());
      seen.codeExchange = form.get("grant_type") === "authorization_code" && !!form.get("code_verifier") && !!form.get("code");
    }
    if (u.href === issuer + "/Patient/" + id) seen.bearerReadAfterExchange = seen.tokenHTTP === 200 && /^Bearer /i.test(req.headers().authorization || "");
  });
  page.on("response", res => {
    const u = new URL(res.url());
    if (u.href === issuer + "/.well-known/smart-configuration") seen.discoveryHTTP = res.status();
    if (u.pathname.endsWith("/auth/token") && res.request().method() === "POST") seen.tokenHTTP = res.status();
    if (u.href === issuer + "/Patient/" + id) seen.patientHTTP = res.status();
  });
  return seen;
}

async function issue(page) {
  const posting = page.waitForRequest(req => req.url() === origin + "/issue");
  await page.locator("#issue").click();
  const request = await posting;
  const body = request.postDataJSON();
  assert.ok(Object.keys(body).length === 1 && typeof body.ciphertext === "string" && body.ciphertext.split(".").length === 5);
  assert.ok(!request.headers().authorization);
  await page.locator("#issued").waitFor();
  const png = PNG.sync.read(await page.locator("#qr").screenshot());
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  const href = await page.locator("#link").getAttribute("href");
  assert.ok(decoded && decoded.data === href);
  return { href: decoded.data, pin: await page.locator("#pin").textContent() };
}

async function reserveFile(page, share) {
  const payload = JSON.parse(Buffer.from(share.href.split("#shlink:/")[1], "base64url"));
  return page.evaluate(async ({ url, pin }) => {
    const manifest = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: "Phase 1 recipient", passcode: pin }) });
    return (await manifest.json()).files[0].location;
  }, { url: payload.url, pin: share.pin });
}
const fileStatus = (page, url) => page.evaluate(async location => (await fetch(location)).status, url);

async function receive(page, link, pin) {
  await page.goto("about:blank");
  await page.goto(link);
  await page.locator("#passcode").fill(pin);
  await page.getByRole("button").click();
  await page.waitForFunction(() => document.getElementById("status").textContent.length > 0);
  return page.locator("#status").textContent();
}

async function checkShare(sender) {
  const preview = await sender.locator("#preview").textContent();
  const context = await browser.newContext();
  try {
    const viewer = await context.newPage();
    const targets = new Set();
    viewer.on("request", req => targets.add(new URL(req.url()).origin));
    const first = await issue(sender);
    assert.equal(await receive(viewer, first.href, "invalid"), "Manifest HTTP 401");
    const encryptedFile = viewer.waitForResponse(res => new URL(res.url()).pathname.startsWith("/f/")).then(res => res.text());
    assert.equal(await receive(viewer, first.href, first.pin), "Opened selected summary.");
    assert.ok(await viewer.locator("#result").textContent() === preview);
    assert.ok(await viewer.evaluate(() => sessionStorage.length === 0 && localStorage.length === 0));
    assert.equal((await context.cookies()).length, 0);
    assert.deepEqual([...targets], [origin]);
    // Corrupt our own test delivery to check the library's integrity rejection.
    const fields = (await encryptedFile).split(".");
    fields[3] = (fields[3][0] === "A" ? "B" : "A") + fields[3].slice(1);
    await viewer.route("**/f/**", route => route.fulfill({ status: 200, contentType: "application/jose", body: fields.join(".") }));
    assert.equal(await receive(viewer, first.href, first.pin), "Unable to verify or open summary.");
    assert.equal(await viewer.locator("#result").textContent(), "");
    await viewer.unroute("**/f/**");
    const reserved = await reserveFile(viewer, first);
    await sender.locator("#revoke").click();
    await sender.locator("#issued").waitFor({ state: "hidden" });
    assert.equal(await fileStatus(viewer, reserved), 404);
    assert.equal(await receive(viewer, first.href, first.pin), "Manifest HTTP 404");
    const second = await issue(sender);
    assert.ok(second.href !== first.href);
    assert.equal(await receive(viewer, second.href, second.pin), "Opened selected summary.");
    assert.equal(await receive(viewer, first.href, first.pin), "Manifest HTTP 404");
    offset += 870000;
    const expiringFile = await reserveFile(viewer, second);
    offset += 31000;
    assert.equal(await receive(viewer, second.href, second.pin), "Manifest HTTP 404");
    assert.equal(await fileStatus(viewer, expiringFile), 404);
    return { qrPixelsDecoded: true, ciphertextOnlyIssue: true, cleanContext: true, previewEqualsPlaintext: true, resourceTypes: JSON.parse(preview).entry.map(e => e.resource.resourceType),
      wrongCodeHTTP: 401, changedCiphertextRejected: true, revokedManifestHTTP: 404, revokedFileHTTP: 404, newShareIndependent: true,
      expiredManifestHTTPWithAdvancedServerClock: 404, expiredFileHTTPWithAdvancedServerClock: 404 };
  } finally { await context.close(); }
}

try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", args: ["--ignore-certificate-errors-spki-list=" + server.spki] });
  report.browser = browser.version();
  for (const id of candidates) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const seen = monitor(page, id);
      stage = "sandbox login " + id;
      await page.goto(origin + "/launch.html");
      await page.getByRole("button").click();
      await page.locator("select option").nth(1).waitFor({ state: "attached", timeout: 60000 });
      const offered = await page.locator("select option").evaluateAll(items => items.map(item => item.value).filter(Boolean));
      if (!offered.includes(id)) {
        report.patients.push({ id, state: "not offered by simulator patient login", offered });
        console.log("Candidate absent from login picker:", id);
        continue;
      }
      await page.locator("select").selectOption(id);
      await page.getByRole("button", { name: "Login" }).click();
      stage = "consent " + id;
      await page.getByRole("button", { name: "Approve" }).click();
      stage = "authorized inventory " + id;
      await page.waitForFunction(() => /Inventory finished|Verification stopped/.test(document.getElementById("status")?.textContent || ""), { }, { timeout: 180000 });
      const summary = JSON.parse(await page.locator("#inventory").textContent());
      assert.equal(summary.id, id);
      assert.deepEqual(seen, { discoveryHTTP: 200, s256: true, callback: true, codeExchange: true, tokenHTTP: 200, patientHTTP: 200, bearerReadAfterExchange: true });
      report.patients.push({ ...summary, exchange: seen });
      console.log(summary.name, summary.inventory);
      if (!report.share && await page.locator("#share").isVisible()) {
        stage = "clean recipient and negative controls";
        report.share = { patient: id, ...await checkShare(page) };
        console.log("Independent recipient and share checks passed.");
      }
    } finally { await context.close(); }
  }
  assert.ok(report.share);
  const types = ["Patient", ...kinds];
  const complete = report.patients.filter(p => p.inventory && types.every(type => p.inventory[type].state === "complete"));
  assert.ok(complete.length >= 2 && types.every(type => complete.some(p => p.inventory[type].count > 0)));
  report.completed = new Date().toISOString();
  await writeFile("phase1/evidence.json", JSON.stringify(report, null, 2) + "\n");
} catch (err) {
  // Browser errors can contain callback URLs or credentials. Never log raw messages.
  const location = String(err.stack).match(/verify\.mjs:(\d+):\d+/);
  console.error("Probe failed at", stage, err.name, err.code || "", "test line", location?.[1]);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
