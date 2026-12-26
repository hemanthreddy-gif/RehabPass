import assert from "node:assert/strict";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { origin as localOrigin, issuerFor, scope, clientId } from "../src/smart/config.mjs";
import { adolfo, alden, choosePatient } from "./sandbox-patients.mjs";
import { start } from "../server/local.mjs";
const require = createRequire(import.meta.url);
const deployed = process.argv.includes("--deployed");
const origin = deployed ? "https://rehabpass.vercel.app" : localOrigin;
const issuer = issuerFor(origin);
const server = deployed ? null : await start();
let browser,
  stage = "starting";
const report = {
  started: new Date().toISOString(),
  target: origin,
  issuer,
  clientId,
  requestedScope: scope,
  redirectUri: origin + "/index.html",
  patients: [],
  builtFiles: {},
};
const labels = [
  "Vital signs",
  "Lab results",
  "Medication review",
  "Conditions & procedures",
  "Allergies",
  "Immunizations",
  "Visits",
  "Timeline",
];
class CheckFailure extends Error {}
function ensure(value, label) {
  if (!value) throw new CheckFailure(label);
}
async function navigate(page, name) {
  const main = page.getByRole("navigation", { name: "Main navigation" });
  if (labels.includes(name)) {
    await main.getByRole("button", { name: "Records", exact: true }).click();
    await page
      .getByRole("navigation", { name: "Record sections" })
      .getByRole("button", { name, exact: true })
      .click();
  } else
    await main
      .getByRole("button", {
        name: name === "Digital passport" ? "Share" : name,
        exact: true,
      })
      .click();
  await page
    .getByRole("heading", {
      level: 1,
      name: name === "Overview" ? "Your overview" : name,
      exact: true,
    })
    .waitFor();
}
async function accessibility(page, forModule) {
  // Inject axe into the automation world using evaluate; the application CSP stays enabled.
  const results = await page.evaluate(
    async () =>
      await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
        reporter: "v2",
      }),
  );
  const violations = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    count: v.nodes.length,
  }));
  if (violations.length)
    console.log("Accessibility", forModule, JSON.stringify(violations));
  return violations;
}
async function interact(page) {
  await navigate(page, "Vital signs");
  const choice = page.getByLabel("Measure and units");
  await choice.waitFor();
  await page.getByRole("button", { name: "Table", exact: true }).click();
  ensure(
    (await page.locator(".chart tbody tr").count()) > 0,
    "empty trend table",
  );
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  await page.getByLabel("Search records").fill("unmatched-filter-zz");
  await page.getByText("No entries match these filters.").waitFor();
  await page.getByLabel("Search records").fill("");
  await navigate(page, "Medication review");
  await page.locator(".record-link").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  const orderStatus = await dialog
    .getByText("Recorded status", { exact: true })
    .locator("..")
    .innerText();
  await page.getByLabel("My medication review").selectOption("Unsure");
  ensure(
    (await dialog.innerText()).includes("Patient-reported"),
    "missing attribution",
  );
  assert.equal(
    await dialog
      .getByText("Recorded status", { exact: true })
      .locator("..")
      .innerText(),
    orderStatus,
  );
  await page.keyboard.press("Escape");
  await navigate(page, "Visits");
  await page.locator(".record-link").first().click();
  await dialog.getByText("Location", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  ensure(
    await page
      .locator(".record-link")
      .first()
      .evaluate((e) => e === document.activeElement),
    "detail focus return",
  );
  await navigate(page, "Timeline");
  await page.getByLabel("Event type").selectOption("MedicationRequest");
  ensure(
    (await page.getByText("Ordered", { exact: true }).count()) > 0,
    "missing order date semantics",
  );
  await page.getByLabel("From", { exact: true }).fill("2099-01-01");
  await page.getByText("No entries match these filters.").waitFor();
  await navigate(page, "My rehab");
  await page
    .getByLabel("My walking or rehabilitation goal response status")
    .selectOption("Declined");
  await navigate(page, "Digital passport");
  await page
    .getByLabel("Passport section", { exact: true })
    .selectOption("Medication review");
  const boxes = page.locator(".check-row input");
  ensure((await boxes.count()) >= 3, "missing medication choices");
  ensure(
    (await page.locator(".check-row input:checked").count()) === 0,
    "optional data initially selected",
  );
  await boxes.nth(1).check();
  await boxes.nth(2).check();
  await boxes.nth(2).uncheck();
  await page
    .getByLabel("Passport section", { exact: true })
    .selectOption("My answers");
  await page.locator(".check-row input").nth(1).check();
  await page.getByRole("button", { name: "Preview selected entries" }).click();
  const preview = page.getByTestId("preview");
  ensure(
    (await preview.locator("article").count()) === 3,
    "unexpected preview size",
  );
  const visibleEntries = preview.locator("article");
  await visibleEntries.getByText("Patient-reported medication review", { exact: true }).waitFor();
  await visibleEntries.getByText("Declined", { exact: true }).waitFor();
  await page.locator(".check-row input").nth(1).uncheck();
  ensure((await preview.count()) === 0, "stale preview visible");
}
async function login(page, patient, decision = "Approve") {
  await page.goto(origin + "/launch.html");
  await choosePatient(page, patient);
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("button", { name: decision, exact: true }).click();
}
async function verifyPagedSelection() {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.goto(origin + "/launch.html");
    await page.getByRole("button", { name: "Sign in to your passport" }).click();
    const directory = page.frameLocator('iframe[title="SMART Health IT R4 patient directory"]');
    const rows = directory.locator("a.patient");
    await rows.first().waitFor();
    const firstPageIds = await rows.locator("footer span").filter({ hasText: /^ID:/ }).allTextContents();
    await directory.getByText("Next", { exact: true }).click();
    await rows.filter({ hasText: firstPageIds[0] }).waitFor({ state: "detached" });
    const row = rows.first();
    const label = (await row.locator("footer span").filter({ hasText: /^ID:/ }).innerText()).trim();
    assert.ok(!firstPageIds.includes(label));
    const id = label.replace(/^ID:\s*/, "");
    assert.match(id, /^[A-Za-z0-9.-]{1,64}$/);
    await row.locator(".patient-select-zone").click();
    await directory.getByRole("button", { name: "OK", exact: true }).click();
    await page.locator(`select option[value="${id}"]:checked`).waitFor({ state: "attached" });
    await page.getByRole("button", { name: "Login", exact: true }).click();
    const [read] = await Promise.all([
      page.waitForResponse(r => r.url() === issuer + "/Patient/" + id),
      page.getByRole("button", { name: "Approve", exact: true }).click(),
    ]);
    assert.equal(read.status(), 200);
    assert.match(read.request().headers().authorization || "", /^Bearer /i);
    assert.equal((await read.json()).id, id);
    console.log("Directory page two: selected identity matched the authorized Patient read.");
  } finally {
    await ctx.close();
  }
}
async function checkFailedRequests() {
  const ctx = await browser.newContext(),
    page = await ctx.newPage();
  try {
    stage = "cancelled standalone sign-in";
    await page.goto(origin + "/launch.html");
    await choosePatient(page, adolfo);
    await page.goto(origin + "/launch.html");
    await page.getByRole("button", { name: "Sign in to your passport" }).waitFor();
    ensure(await page.evaluate(() => sessionStorage.length === 0), "abandoned launch retained state");
    stage = "sandbox consent denial";
    let exchanged=false;
    const observeToken=req=>{if(req.method()==="POST"&&new URL(req.url()).pathname.endsWith("/auth/token"))exchanged=true};
    page.on("request",observeToken);
    await login(page, adolfo, "Deny");
    await page.waitForLoadState("domcontentloaded");
    const denialSurface=new URL(page.url()).origin;
    console.log("Denial destination",denialSurface===origin?"local app":"sandbox", "token exchange",exchanged);
    if(denialSurface===origin){
      await page.getByRole("button",{name:"Sign in to your passport"}).waitFor();
    }else{
      ensure(denialSurface===new URL(issuer).origin,"unexpected denial origin");
      // A sandbox can display its own denial page instead of redirecting.
      await page.goto(origin+"/launch.html");
      await page.getByRole("button",{name:"Sign in to your passport"}).waitFor();
    }
    page.off("request",observeToken);
    ensure(!exchanged,"token exchange after consent denial");
    ensure(
      await page.evaluate(() => sessionStorage.length === 0),
      "denial retained session",
    );
    stage = "section failure and retry";
    // Only HTTP status is simulated. Successful retries go to the real authorized sandbox.
    const denied = (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/json",
        body: "{}",
      });
    const allergy = issuer + "/AllergyIntolerance?**",
      carePlan = issuer + "/CarePlan?**";
    await page.route(allergy, denied);
    await page.route(carePlan, denied);
    await login(page, adolfo);
    await page
      .getByText("AllergyIntolerance · denied", { exact: true })
      .waitFor({ timeout: 180000 });
    await navigate(page, "Digital passport");
    await page.getByLabel("Passport section").selectOption("Allergies");
    await page.getByText("No eligible entries in this selection.").waitFor();
    await navigate(page, "Allergies");
    await page.unroute(allergy);
    await page.getByRole("button", { name: "Retry record load" }).click();
    await page.locator(".record-link").first().waitFor({ timeout: 180000 });
    stage = "sign-out during retry";
    await navigate(page, "Overview");
    await page.getByText("CarePlan · denied", { exact: true }).waitFor();
    let release, started;
    const waiting = new Promise((r) => {
        started = r;
      }),
      hold = new Promise((r) => {
        release = r;
      });
    await page.unroute(carePlan);
    await page.route(carePlan, async (route) => {
      started();
      await hold;
      await route.abort().catch(() => {});
    });
    try {
      await page.getByRole("button", { name: "Retry record load" }).click();
      let timeout;
      try {
        await Promise.race([waiting,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new CheckFailure("retry request timeout")),30000)})]);
      } finally { clearTimeout(timeout) }
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
    } finally {
      release();
    }
    await page
      .getByRole("button", { name: "Sign in to your passport" })
      .waitFor();
    ensure(
      await page.evaluate(
        () =>
          sessionStorage.length === 0 &&
          !document.querySelector(".record-link"),
      ),
      "stale data after sign-out",
    );
    stage = "expired authorization";
    await page.unroute(carePlan);
    await page.route(carePlan, route => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await login(page, alden);
    await page.getByText("Your session expired. Sign in again.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Sign in to your passport" }).waitFor();
    ensure(await page.evaluate(() => sessionStorage.length === 0 &&
      !document.querySelector('.record-link, [data-testid="preview"]')), "expired session retained patient data");
    return [
      "Abandoned login cleared pending SMART state on return",
      "HTTP 401 during authorized search ended session and cleared patient view",
      "Deny selected, no code exchange; signed-out entry clears state",
      "HTTP 403 shown as denied",
      "denied entries unavailable to preview",
      "live retry recovered allergy rows",
      "sign-out with pending request cleared record",
    ];
  } finally {
    await ctx.close();
  }
}
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: server ? ["--ignore-certificate-errors-spki-list=" + server.spki] : [],
  });
  stage = "browse beyond the initial directory page";
  await verifyPagedSelection();
  report.pagedSelectionVerified = true;
  for (const [i, { name, id }] of [adolfo, alden].entries()) {
    const ctx = await browser.newContext();
    try {
      const page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on("pageerror", () => errors.push("browser exception"));
      const exchange = {};
      const dataCounts = {};
      page.on("request", (req) => {
        const u = new URL(req.url());
        if (
          u.pathname.endsWith("/auth/authorize") &&
          u.searchParams.get("response_type") === "code"
        )
          exchange.pkce =
            u.searchParams.get("code_challenge_method") === "S256";
        if (u.pathname.endsWith("/auth/token") && req.method() === "POST") {
          const p = new URLSearchParams(req.postData());
          exchange.codeVerifier =
            !!p.get("code_verifier") &&
            p.get("grant_type") === "authorization_code";
        }
        if (u.href === issuer + "/Patient/" + id)
          exchange.patientBearer =
            exchange.token === 200 &&
            /^Bearer /i.test(req.headers().authorization || "");
      });
      page.on("response", (res) => {
        const u = new URL(res.url());
        if (
          u.pathname.endsWith("/auth/token") &&
          res.request().method() === "POST"
        )
          exchange.token = res.status();
        if (u.href === issuer + "/Patient/" + id)
          exchange.patient = res.status();
      });
      stage = name + " launch";
      const [tokenResponse] = await Promise.all([
        page.waitForResponse(res => res.url() === issuer.replace(/\/fhir$/, "/auth/token") &&
          res.request().method() === "POST", { timeout: 90000 }),
        login(page, { name, id }),
      ]);
      const grantedScope = (await tokenResponse.json()).scope || "not reported";
      stage = name + " inventory";
      await page
        .getByRole("heading", { name, exact: true })
        .waitFor({ timeout: 200000 });
      assert.deepEqual(exchange, {
        pkce: true,
        codeVerifier: true,
        token: 200,
        patientBearer: true,
        patient: 200,
      });
      for (const row of await page.locator(".coverage-row").all()) {
        const s = await row.locator("b").innerText();
        ensure(s.includes("complete"), "incomplete coverage");
        dataCounts[await row.locator("span").innerText()] = parseInt(s);
      }
      ensure(
        Object.keys(dataCounts).length === 8 &&
          Object.values(dataCounts).every((n) => n > 0),
        "inventory incomplete",
      );
      await page.evaluate(
        await (
          await import("node:fs/promises")
        ).readFile(require.resolve("axe-core/axe.min.js"), "utf8"),
      );
      const patient = {
        name,
        id,
        exchange,
        grantedScope,
        dataCounts,
        viewports: {},
        accessibility: [],
      };
      patient.datedComparison = await page.locator(".metric").filter({ hasText: "Previous" }).first().innerText();
      await navigate(page, "My rehab");
      patient.mobilityPrompt = await page.getByText(/No matching mobility assessment was identified|Mobility-related records are available below/).innerText();
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        const checked = [];
        for (const m of [
          "Overview",
          ...labels,
          "My rehab",
          "Digital passport",
        ]) {
          stage = name + " " + m + " " + width;
          await navigate(page, m);
          if (
            process.env.REHABPASS_PREVIEW &&
            i === 0 &&
            width === 1440 &&
            m === "Overview"
          )
            await page.screenshot({ path: process.env.REHABPASS_PREVIEW });
          ensure(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= window.innerWidth + 1,
            ),
            "horizontal overflow",
          );
          if (labels.includes(m))
            ensure(
              (await page.locator(".record-link").count()) > 0,
              "empty live module",
            );
          const violations = await accessibility(page, m);
          if (violations.length)
            patient.accessibility.push({ width, module: m, violations });
          checked.push(m);
        }
        patient.viewports[width] = checked;
      }
      stage = name + " module interactions";
      await interact(page);
      stage = name + " sign-out";
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page
        .getByRole("button", { name: "Sign in to your passport" })
        .waitFor();
      ensure(
        await page.evaluate(
          () => sessionStorage.length === 0 && localStorage.length === 0,
        ),
        "retained session",
      );
      ensure(!errors.length, "browser exception");
      patient.interactions = [
        "chart and exact-value table",
        "empty search",
        "dated medication self-report",
        "visit detail keyboard return",
        "timeline type and date filters",
        "declined intake response",
        "opt-in selection and invalidated preview",
        "sign-out",
      ];
      report.patients.push(patient);
      console.log(
        name,
        "both layouts and interactions passed. Accessibility findings:",
        patient.accessibility.length,
      );
    } finally {
      await ctx.close();
    }
  }
  report.failureChecks = await checkFailedRequests();
  for(const file of ["index.html",...(await readdir("dist/assets")).map(n=>"assets/"+n)]){
    const bytes = await readFile("dist/"+file);
    if (deployed) {
      const response = await fetch(origin + "/" + file);
      ensure(response.ok && Buffer.from(await response.arrayBuffer()).equals(bytes), "deployed file differs from release build");
    }
    report.builtFiles[file]=createHash("sha256").update(bytes).digest("hex");
  }
  report.completed = new Date().toISOString();
  await mkdir("test-results", { recursive: true });
  await writeFile(
    deployed ? "test-results/deployed-records.json" : "test-results/local-records.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  ensure(
    report.patients.every((p) => !p.accessibility.length),
    "accessibility findings",
  );
} catch (e) {
  console.error(
    "Stopped at",
    stage,
    e instanceof CheckFailure ? e.message : e.name,
    "lines",
    Array.from(
      String(e.stack).matchAll(/records\.browser\.mjs:(\d+)/g),
      (m) => m[1],
    ).join(", "),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
