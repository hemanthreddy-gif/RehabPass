import test from "node:test";
import assert from "node:assert/strict";
import {
  age,
  dateText,
  elapsedDays,
  mapRecord,
  ordered,
  previousReading,
} from "../src/records.ts";
import { search } from "../src/smart/search.mjs";
import { issuer } from "../src/smart/config.mjs";

// Isolated contract examples. Only the test runner imports this file.
const coding = (code, display) => ({
  coding: [{ system: "http://loinc.org", code, display }],
});
const quantity = (value, unit) => ({
  value,
  unit,
  system: "http://unitsofmeasure.org",
  code: unit,
});
const patient = "unit-test-identity";
const example = (overrides = {}) => ({
  resourceType: "Observation",
  id: "unit-test-value",
  subject: { reference: "Patient/" + patient },
  status: "final",
  code: coding("test", "Test measure"),
  effectiveDateTime: "2001-01-02T03:04:05-05:00",
  valueQuantity: quantity(1.25, "mm"),
  ...overrides,
});
const bundle = (records, next, total) => ({
  resourceType: "Bundle",
  type: "searchset",
  entry: records.map((resource) => ({ resource })),
  total,
  link: next ? [{ relation: "next", url: next }] : [],
});
const client = (...pages) => ({
  request: async () => {
    const page = pages.shift();
    if (page instanceof Error) throw page;
    assert.ok(page, "unexpected additional page request");
    return page;
  },
});

test("age requires a full birthday and honors the birthday boundary", () => {
  assert.equal(age(), undefined);
  assert.equal(age("2001-02"), undefined);
  assert.equal(age("2001-02-04", new Date(2025, 1, 3)), 23);
  assert.equal(age("2001-02-04", new Date(2025, 1, 4)), 24);
  assert.equal(dateText("2001"), "2001");
});
test("a BP panel retains its own components, qualified units and source timestamp", () => {
  const component = (code, v) => ({
    code: coding(code),
    valueQuantity: quantity(v, "mm[Hg]"),
  });
  const panel = example({
    code: coding("85354-9"),
    valueQuantity: undefined,
    component: [component("8480-6", 1), component("8462-4", 2)],
  });
  const first = mapRecord(panel);
  const next = mapRecord({
    ...panel,
    id: "second",
    component: [component("8480-6", 3)],
  });
  assert.equal(first.title, "Blood pressure");
  assert.equal(mapRecord({...panel,component:[...panel.component].reverse()}).overviewValue,"1 / 2 mmHg");
  assert.equal(next.overviewValue,undefined);
  assert.equal(mapRecord({...panel,component:[panel.component[0],{...panel.component[1],valueQuantity:quantity(2,"kPa")}]}).overviewValue,undefined);
  assert.deepEqual(
    first.points.map((p) => p.numeric),
    [1, 2],
  );
  assert.deepEqual(
    next.points.map((p) => p.numeric),
    [3],
  );
  assert.equal(first.date, panel.effectiveDateTime);
});
test("prior-reading comparison excludes incompatible units and nonfinal results", () => {
  const current = mapRecord(example({ effectiveDateTime: "2003-01-01" }));
  const earlier = mapRecord(example());
  const incompatible = mapRecord(
    example({
      effectiveDateTime: "2002-01-01",
      valueQuantity: quantity(1, "cm"),
    }),
  );
  const pending = mapRecord(
    example({ effectiveDateTime: "2002-02-01", status: "preliminary" }),
  );
  assert.equal(
    previousReading(current, [current, pending, incompatible, earlier]),
    earlier,
  );
  assert.equal(previousReading(current, [incompatible]), undefined);
  assert.equal(elapsedDays("2002-01-01", new Date(2002, 0, 3)), "2 days ago");
});
test("trend series require comparable units, identifiable codes, confirmed status and dates", () => {
  const original = mapRecord(example());
  assert.notEqual(
    original.points[0].key,
    mapRecord(example({ valueQuantity: quantity(1.25, "cm") })).points[0].key,
  );
  for (const change of [
    { status: "preliminary" },
    { status: "entered-in-error" },
    { status: "cancelled" },
    { effectiveDateTime: undefined },
    { code: { text: "Uncoded" } },
    { valueQuantity: { ...quantity(1, "mm"), comparator: "<" } },
    { modifierExtension: [{ url: "urn:test" }] },
  ])
    assert.deepEqual(mapRecord(example(change)).points, []);
  assert.equal(mapRecord(example({ status: "corrected" })).points.length, 1);
});
test("textual laboratory findings and source reference ranges retain their meaning", () => {
  const r = mapRecord(
    example({
      category: [
        {
          coding: [
            {
              system:
                "http://terminology.hl7.org/CodeSystem/observation-category",
              code: "laboratory",
            },
          ],
        },
      ],
      valueQuantity: undefined,
      valueString: "Text from test input",
      referenceRange: [{ text: "Supplied range" }],
    }),
  );
  assert.equal(r.module, "Lab results");
  assert.equal(r.summary, "Text from test input");
  assert.deepEqual(r.points, []);
  assert.ok(r.fields.some(([, v]) => v === "Supplied range"));
});
test("orders keep contained medication names, unresolved reference state and authored date", () => {
  const order = {
    resourceType: "MedicationRequest",
    id: "order",
    status: "active",
    authoredOn: "2001-02-04",
    medicationReference: { reference: "#contained" },
    contained: [
      {
        id: "contained",
        resourceType: "Medication",
        code: { text: "Test-only name" },
      },
    ],
  };
  assert.equal(mapRecord(order).title, "Test-only name");
  assert.equal(mapRecord(order).dateLabel, "Ordered");
  assert.equal(
    mapRecord({ ...order, contained: [] }).title,
    "Unresolved medication reference",
  );
});
test("disputed condition status, negative allergy documentation and vaccine status remain distinct", () => {
  const condition = {
    resourceType: "Condition",
    id: "c",
    clinicalStatus: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/condition-clinical",
          code: "active",
        },
      ],
    },
  };
  assert.equal(mapRecord(condition).group, "Active conditions");
  assert.equal(
    mapRecord({
      ...condition,
      verificationStatus: { coding: [{ code: "refuted" }] },
    }).group,
    "Uncertain or disputed conditions",
  );
  assert.equal(
    mapRecord({
      resourceType: "AllergyIntolerance",
      id: "a",
      code: {
        coding: [{ system: "http://snomed.info/sct", code: "716186003" }],
      },
    }).group,
    "Explicit negative documentation",
  );
  assert.equal(
    mapRecord({ resourceType: "Immunization", id: "i", status: "not-done" })
      .group,
    "Not given",
  );
});
test("undated source events remain undated and plan periods keep their own meaning", () => {
  const undated = mapRecord({
    resourceType: "Procedure",
    id: "p",
    status: "preparation",
  });
  const visit = mapRecord({
    resourceType: "Encounter",
    id: "v",
    status: "finished",
    period: { start: "2002-01-01" },
  });
  const plan = mapRecord({
    resourceType: "CarePlan",
    id: "cp",
    status: "draft",
    period: { start: "2001-01-01" },
  });
  assert.equal(visit.fields.find(([k]) => k === "Location")[1], "Not recorded");
  assert.equal(plan.dateLabel, "Plan start");
  assert.deepEqual(
    ordered([plan, undated, visit]).map((i) => i.key),
    [visit.key, plan.key, undated.key],
  );
});
test("empty search success differs from denial, expired token, invalid response and outage", async () => {
  for (const [response, state] of [
    [bundle([]), "complete"],
    [{ resourceType: "OperationOutcome" }, "invalid"],
    [Object.assign(Error(), { statusCode: 403 }), "denied"],
    [Object.assign(Error(), { statusCode: 401 }), "expired"],
    [Error(), "unavailable"],
  ]) {
    const result = await search(client(response), "Observation", patient);
    assert.equal(result.count, 0);
    assert.equal(result.state, state);
  }
});
test("deduplicates pages, rejects foreign identities and preserves verified partial results", async () => {
  const one = example(),
    foreign = example({
      id: "foreign",
      subject: { reference: "Patient/different" },
    });
  const next = issuer + "?_getpages=test";
  const partial = await search(
    client(bundle([one], next), bundle([one, foreign])),
    "Observation",
    patient,
  );
  assert.equal(partial.count, 1);
  assert.equal(partial.excluded, 1);
  assert.equal(partial.duplicates, 1);
  assert.equal(partial.state, "partial");
  const interrupted = await search(
    client(bundle([one], next), Error()),
    "Observation",
    patient,
  );
  assert.equal(interrupted.count, 1);
  assert.equal(interrupted.state, "partial");
  assert.equal(
    (await search(client(bundle([one], undefined, 2)), "Observation", patient))
      .state,
    "partial",
  );
});
test("foreign pagination services never receive a request and abort discards stale work", async () => {
  assert.equal(
    (
      await search(
        client(bundle([example()], "https://example.invalid/next")),
        "Observation",
        patient,
      )
    ).state,
    "partial",
  );
  const abort = new AbortController();
  await assert.rejects(
    search(
      {
        request: async () => {
          abort.abort();
          return bundle([example()]);
        },
      },
      "Observation",
      patient,
      abort.signal,
    ),
  );
});
test("Immunization and AllergyIntolerance require a matching patient reference", async () => {
  for (const kind of ["Immunization", "AllergyIntolerance"]) {
    const result = await search(
      client(
        bundle([
          {
            resourceType: kind,
            id: "right",
            patient: { reference: issuer + "/Patient/" + patient },
          },
          {
            resourceType: kind,
            id: "wrong",
            subject: { reference: "Patient/" + patient },
          },
        ]),
      ),
      kind,
      patient,
    );
    assert.equal(result.count, 1);
    assert.equal(result.excluded, 1);
  }
});
