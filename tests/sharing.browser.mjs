import { mkdir, writeFile, mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { cameraScan } from "./camera-scan.mjs";
import { base64url, compactDecrypt } from "jose";
import { start } from "../server/local.mjs";
import { origin as localOrigin, issuerFor, candidates } from "../src/smart/config.mjs";

const folder = await mkdtemp(join(tmpdir(), "rehabpass-sharing-"));
let offset = 0,
  browser,
  stage = "local service";
const deployed = process.argv.includes("--deployed");
const origin = deployed ? "https://rehabpass.vercel.app" : localOrigin;
const issuer = issuerFor(origin);
const recipientOrigin = deployed ? origin : "https://127.0.0.1:47232";
const server = deployed ? null : await start({
  recipient: { origin: recipientOrigin, bind: "127.0.0.1" },
  now: () => Date.now() + offset,
  dbPath: join(folder, "test.sqlite"),
});
const report = { started: new Date().toISOString(), target: origin, patients: [] };
class Failed extends Error {}
const check = (ok, msg) => {
  if (!ok) throw new Failed(msg);
};
const params = (href) =>
  JSON.parse(Buffer.from(href.split("#shlink:/")[1], "base64url"));
async function create(sender, withCamera = false) {
  const previousCards=await sender.locator(".share-history article").count();
  const upload = sender.waitForRequest((r) =>
    new URL(r.url()).pathname.startsWith("/publish/"),
  );
  await sender.getByRole("button", { name: "Encrypt and create link" }).click();
  const body = (await upload).postDataJSON();
  check(
    Object.keys(body).join() === "ciphertext",
    "unexpected publication body",
  );
  const card = sender.locator(".share-history article").first();
  await sender.waitForFunction(n=>document.querySelectorAll(".share-history article").length===n+1,previousCards);
  // Wait for the new image and link, including when a previous share is visible.
  const image = card.getByAltText("Scan to open this passport");
  await image.waitFor();
  const link = await card.getByText("Open recipient link").getAttribute("href");
  const png = PNG.sync.read(await image.screenshot());
  const scan = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  check(scan?.data === link, "QR does not match link");
  await card.getByRole("button", { name: "Copy link" }).click();
  check(
    await sender.evaluate(
      async (expected) => (await navigator.clipboard.readText()) === expected,
      link,
    ),
    "clipboard mismatch",
  );
  const scanned = withCamera
    ? await cameraScan(png, await mkdtemp(join(folder, "camera-")), server?.spki, recipientOrigin)
    : scan.data;
  check(scanned === link, "camera scan mismatch");
  return {
    href: scanned,
    pin: await card.locator("output").textContent(),
    cipher: body.ciphertext,
  };
}
async function receive(page, s, pin, success) {
  await page.goto("about:blank");
  await page.goto(s.href);
  await page.getByLabel("Separate passcode").fill(pin);
  await page.getByRole("button", { name: "Open passport" }).click();
  if (success) {
    await page.getByTestId("preview").waitFor();
    return;
  }
  await page.waitForFunction(
    () =>
      document.querySelector('[role="status"]')?.textContent.trim().length > 0,
  );
  check(
    !(await page.getByTestId("preview").count()),
    "plaintext after rejection",
  );
  return page.getByRole("status").innerText();
}
async function reserve(page, s) {
  return page.evaluate(
    async ({ url, pin }) => {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passcode: pin,
          recipient: "Independent test reader",
        }),
      });
      return { status: r.status, manifest: await r.json() };
    },
    { url: params(s.href).url, pin: s.pin },
  );
}
const fileStatus = (page, url) =>
  page.evaluate(async (u) => (await fetch(u)).status, url);
async function checkPatient(id, name) {
  const senderContext = await browser.newContext({
      permissions: ["clipboard-read", "clipboard-write"],
    }),
    readerContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
  try {
    const sender = await senderContext.newPage(),
      reader = await readerContext.newPage(),
      origins = new Set(),
      wire = [];
    reader.on("request", (r) => {
      origins.add(new URL(r.url()).origin);
      wire.push(r.url());
    });
    stage = name + " standalone launch";
    const token = sender.waitForResponse(
      (r) =>
        r.url() === issuer.replace(/\/fhir$/, "/auth/token") &&
        r.request().method() === "POST",
    );
    const patient = sender.waitForResponse(
      (r) => r.url() === issuer + "/Patient/" + id,
    );
    await sender.goto(origin + "/launch.html");
    await sender
      .getByRole("button", { name: "Sign in to your passport" })
      .click();
    await sender.locator("select").selectOption(id);
    await sender.getByRole("button", { name: "Login", exact: true }).click();
    await sender.getByRole("button", { name: "Approve", exact: true }).click();
    const t = await token,
      pat = await patient;
    check(
      t.status() === 200 &&
        new URLSearchParams(t.request().postData()).has("code_verifier") &&
        pat.status() === 200 &&
        /^Bearer /i.test(pat.request().headers().authorization || ""),
      "SMART exchange",
    );
    await sender
      .getByRole("heading", { name, exact: true })
      .waitFor({ timeout: 180000 });
    const nav = sender.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("button", { name: "Records", exact: true }).click();
    await sender
      .getByRole("navigation", { name: "Record sections" })
      .getByRole("button", { name: "Medication review" })
      .click();
    const sourceIds = [];
    for (const i of [0, 1]) {
      await sender.locator(".record-link").nth(i).click();
      const dialog = sender.getByRole("dialog");
      sourceIds.push(
        await dialog
          .getByText("Source ID", { exact: true })
          .locator("..")
          .locator("dd")
          .textContent(),
      );
      if (i === 0)
        await sender.getByLabel("My medication review").selectOption("Unsure");
      await sender.keyboard.press("Escape");
    }
    stage = name + " selection and consent";
    await nav.getByRole("button", { name: "My rehab", exact: true }).click();
    const question = "My walking or rehabilitation goal";
    await sender
      .getByLabel(question + " response status")
      .selectOption("Answered");
    await sender
      .getByLabel(question + " answer")
      .fill("I want to walk to the bus stop.");
    await nav.getByRole("button", { name: "Share", exact: true }).click();
    const group = sender.getByLabel("Passport section");
    await sender.locator(".check-row input").nth(1).check();
    await group.selectOption("Medication review");
    await sender.locator(".check-row input").nth(1).check();
    await sender.locator(".check-row input").nth(2).check();
    await sender.locator(".check-row input").nth(2).uncheck();
    await group.selectOption("My answers");
    await sender.locator(".check-row input").nth(1).check();
    await sender
      .getByRole("button", { name: "Preview selected entries" })
      .click();
    const preview = sender.getByTestId("preview"),
      expected = await preview.locator("pre").textContent(),
      display = await preview.innerText();
    const doc = JSON.parse(expected),
      resources = doc.entry.map((e) => e.resource);
    check(
      resources[0].resourceType === "Composition" && doc.type === "document",
      "missing Composition",
    );
    check(
      resources.find((r) => r.resourceType === "Patient")?.id === id,
      "incorrect identity",
    );
    check(
      resources.filter((r) => r.resourceType === "Observation").length === 1 &&
        resources.filter((r) => r.resourceType === "MedicationRequest")
          .length === 1,
      "clinical selection",
    );
    check(
      resources.some((r) => r.resourceType + "/" + r.id === sourceIds[0]) &&
        !expected.includes(sourceIds[1].split("/")[1]),
      "medication omission",
    );
    check(
      resources.length === 8 &&
        resources.filter((r) => r.resourceType === "QuestionnaireResponse")
          .length === 2,
      "unexpected bundled resource",
    );
    check(
      display.includes("I want to walk to the bus stop.") &&
        display.includes("Unsure"),
      "missing attributed answers",
    );
    const urls = new Set(doc.entry.map((e) => e.fullUrl));
    function verifyRefs(x) {
      if (!x || typeof x !== "object") return;
      for (const [k, v] of Object.entries(x)) {
        if (k === "reference" || k === "questionnaire")
          check(urls.has(v), "unresolved document reference");
        verifyRefs(v);
      }
    }
    verifyRefs(doc);
    stage = name + " offline sharing";
    await senderContext.setOffline(true);
    try {
      await sender.getByRole("button", { name: "Encrypt and create link" }).click();
      await sender.getByText(/Sharing failed\. Check your connection/).waitFor();
      check((await sender.locator(".share-history article").count()) === 0, "offline creation displayed a share");
    } finally {
      await senderContext.setOffline(false);
    }
    await sender.getByLabel("Expires after").selectOption("3600");
    stage = name + " virtual camera scan";
    const first = await create(sender, true);
    stage = name + " independent recipient";
    const wrong = first.pin === "000000" ? "000001" : "000000";
    check(
      (await receive(reader, first, wrong, false)).includes("remaining: 4"),
      "wrong passcode handling",
    );
    const fileResponse = reader
      .waitForResponse((r) => new URL(r.url()).pathname.startsWith("/f/"))
      .then(async (r) => ({
        text: await r.text(),
        url: r.url(),
        cache: r.headers()["cache-control"],
      }));
    await receive(reader, first, first.pin, true);
    const downloaded = await fileResponse,
      recipient = reader.getByTestId("preview");
    check(
      (await recipient.innerText()) === display &&
        (await recipient.locator("pre").textContent()) === expected,
      "recipient-preview mismatch",
    );
    const clear = await compactDecrypt(
      downloaded.text,
      base64url.decode(params(first.href).key),
    );
    check(
      downloaded.text === first.cipher &&
        new TextDecoder().decode(clear.plaintext) === JSON.stringify(doc),
      "delivered plaintext mismatch",
    );
    check(
      downloaded.cache === "no-store" &&
        (await fileStatus(reader, downloaded.url)) === 404,
      "file ticket reuse",
    );
    check(
      origins.size === 1 &&
        origins.has(recipientOrigin) &&
        (await reader.evaluate(
          () => sessionStorage.length === 0 && localStorage.length === 0,
        )) &&
        (await readerContext.cookies()).length === 0,
      "reader session independence",
    );
    check(
      wire.every(
        (u) => !u.includes(params(first.href).key) && !u.includes("shlink:"),
      ),
      "fragment sent in request",
    );
    stage = name + " negative controls";
    const fields = downloaded.text.split(".");
    fields[3] = (fields[3][0] === "A" ? "B" : "A") + fields[3].slice(1);
    await reader.route("**/f/**", (r) =>
      r.fulfill({
        status: 200,
        contentType: "application/jose",
        body: fields.join("."),
      }),
    );
    check(
      (await receive(reader, first, first.pin, false)).includes(
        "could not be verified",
      ),
      "changed ciphertext accepted",
    );
    await reader.unroute("**/f/**");
    const changed = {
      ...params(first.href),
      exp: params(first.href).exp + 86400,
    };
    check(
      (
        await receive(
          reader,
          {
            ...first,
            href:
              recipientOrigin +
              "/viewer#shlink:/" +
              base64url.encode(JSON.stringify(changed)),
          },
          first.pin,
          false,
        )
      ).includes("could not be verified"),
      "altered link expiry accepted",
    );
    const reserved = (await reserve(reader, first)).manifest.files[0].location;
    await sender
      .getByRole("button", { name: "Revoke share", exact: true })
      .click();
    await sender.locator('[data-share-status="Revoked"]').waitFor();
    check(
      (await fileStatus(reader, reserved)) === 404 &&
        (await reserve(reader, first)).status === 404,
      "revocation enforcement",
    );
    check(
      (await receive(reader, first, first.pin, false)).includes(
        "expired or been revoked",
      ),
      "revoked reader",
    );
    await sender.getByLabel("Expires after").selectOption("900");
    const second = await create(sender);
    check(
      second.href !== first.href &&
        params(first.href).key !== params(second.href).key,
      "new-share isolation",
    );
    await receive(reader, second, second.pin, true);
    // Changing the draft invalidates its preview but leaves the issued snapshot immutable.
    await group.selectOption("Medication review");
    await sender.locator(".check-row input").nth(2).check();
    check(!(await sender.getByTestId("preview").count()),"draft still shows stale preview");
    await receive(reader,second,second.pin,true);
    check(await reader.getByTestId("preview").locator("pre").textContent()===expected,"issued snapshot changed with draft");
    await sender.locator(".check-row input").nth(2).uncheck();
    await sender.getByRole("button",{name:"Preview selected entries"}).click();
    // Public deployments always use wall time. The isolated local test controls its clock.
    if (deployed) {
      console.log(name, "waiting for the issued 15-minute link to expire.");
      await delay(Math.max(0, params(second.href).exp * 1000 - Date.now() - 30000));
    } else offset += 870000;
    const expiring = (await reserve(reader, second)).manifest.files[0].location;
    if (deployed) await delay(Math.max(0, params(second.href).exp * 1000 - Date.now() + 1500));
    else offset += 31000;
    check(
      (await fileStatus(reader, expiring)) === 404 &&
        (await reserve(reader, second)).status === 404,
      "expiry enforcement",
    );
    check(
      (await receive(reader, second, second.pin, false)).includes(
        "expired or been revoked",
      ),
      "expired reader",
    );
    const third=await create(sender);
    await sender.getByRole("button",{name:"Sign out",exact:true}).click();
    await sender.getByRole("button",{name:"Revoke all and sign out"}).click();
    await sender.getByRole("button",{name:"Sign in to your passport"}).waitFor();
    check((await reserve(reader,third)).status===404,"revoke-all left active share");
    check(await sender.evaluate(()=>sessionStorage.length===0&&localStorage.length===0),"management data remained after sign-out");
    report.patients.push({
      name,
      id,
      smartCodeExchange: true,
      selected: [
        "Patient identity",
        "one vital Observation",
        "one MedicationRequest",
        "one dated medication review",
        "one dated rehabilitation goal",
      ],
      excludedMedicationAbsent: true,
      resolvableReferences: true,
      visiblePreviewEqual: true,
      exactDocumentEqual: true,
      independentJweDecryption: true,
      cleanRecipient: true,
      offlineCreationRejectedAndRetrySucceeded: true,
      virtualCameraScan: true,
      physicalPhoneScan: false,
      separateRecipientOrigin: recipientOrigin !== origin,
      qrPixelScan: true,
      clipboard: true,
      wrongCodeRemaining: 4,
      changedCiphertextRejected: true,
      alteredExpiryHintRejected: true,
      revokedManifestAndOutstandingFile: 404,
      expiredManifestAndOutstandingFile: 404,
      serverClockAdvancedSeconds: deployed ? 0 : 901,
      oneUseFile: true,
      newShareIsolation: true,
      snapshotImmutableAfterEdit:true,
      revokeAllOnSignout:true,
    });
    console.log(name, "complete.");
  } finally {
    await readerContext.close();
    await senderContext.close();
  }
}
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: server ? ["--ignore-certificate-errors-spki-list=" + server.spki] : [],
  });
  if (deployed) {
    const runs = await Promise.allSettled([checkPatient(candidates[2], "Adolfo Marquardt"), checkPatient(candidates[3], "Alden Considine")]);
    for (const run of runs) if (run.status === "rejected") throw run.reason;
  } else {
    await checkPatient(candidates[2], "Adolfo Marquardt");
    await checkPatient(candidates[3], "Alden Considine");
  }
  report.finished = new Date().toISOString();
  report.builtFiles={};
  for(const path of ["index.html","viewer.html",...(await readdir("dist/assets")).map(n=>"assets/"+n)]){
    const bytes = await readFile("dist/"+path);
    if (deployed) {
      const response = await fetch(origin + "/" + path);
      check(response.ok && Buffer.from(await response.arrayBuffer()).equals(bytes), "deployed file differs from release build");
    }
    report.builtFiles[path]=createHash("sha256").update(bytes).digest("hex");
  }
  await mkdir("test-results", { recursive: true });
  await writeFile(
    deployed ? "test-results/deployed-sharing.json" : "test-results/local-sharing.json",
    JSON.stringify(report, null, 2) + "\n",
  );
} catch (e) {
  console.error(
    "Stopped at",
    stage,
    e instanceof Failed ? e.message : e.name,
    "line",
    String(e.stack)
      .match(/sharing\.browser\.mjs:(\d+)/g)
      ?.slice(0, 3),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
  await rm(folder, { recursive: true, force: true });
}
