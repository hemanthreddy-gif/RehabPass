import type * as F from "fhir/r4";
import { issuer } from "../phase1/config.mjs";
import { mapRecord, type Clinical, type Kind, type Field } from "./records";
import type { Notes } from "./components";
import type { Answer } from "./passport";

// These schemas copy only the fields used in the disclosed clinical projection.
// No source narratives, extensions, identifiers or reference URLs are copied.
type Schema = { [key: string]: true | Schema };
const coding: Schema = { system: true, code: true, display: true };
const concept: Schema = { text: true, coding };
const qty: Schema = {
  value: true,
  comparator: true,
  unit: true,
  system: true,
  code: true,
};
const period: Schema = { start: true, end: true },
  range: Schema = { low: qty, high: qty };
const display: Schema = { display: true };
const result: Schema = {
  code: concept,
  valueQuantity: qty,
  valueString: true,
  valueBoolean: true,
  valueInteger: true,
  valueCodeableConcept: concept,
  valueRange: range,
  valueRatio: { numerator: qty, denominator: qty },
  valueTime: true,
  valueDateTime: true,
  valuePeriod: period,
  dataAbsentReason: concept,
  interpretation: concept,
  referenceRange: {
    low: qty,
    high: qty,
    text: true,
    type: concept,
    appliesTo: concept,
    age: range,
  },
};
const schemas: Record<Kind, Schema> = {
  Observation: {
    ...result,
    status: true,
    category: concept,
    effectiveDateTime: true,
    effectiveInstant: true,
    effectivePeriod: period,
    issued: true,
    component: result,
  },
  MedicationRequest: {
    status: true,
    intent: true,
    doNotPerform: true,
    authoredOn: true,
    medicationCodeableConcept: concept,
    medicationReference: display,
    requester: display,
    dosageInstruction: {
      text: true,
      route: concept,
      doseAndRate: { doseQuantity: qty, doseRange: range },
      timing: { code: concept },
    },
    dispenseRequest: { validityPeriod: period },
  },
  Condition: {
    code: concept,
    clinicalStatus: concept,
    verificationStatus: concept,
    onsetDateTime: true,
    onsetPeriod: period,
    onsetString: true,
    onsetAge: qty,
    onsetRange: range,
    abatementDateTime: true,
    abatementPeriod: period,
    abatementString: true,
    abatementAge: qty,
    abatementRange: range,
    recordedDate: true,
  },
  Procedure: {
    code: concept,
    status: true,
    performedDateTime: true,
    performedPeriod: period,
    performedString: true,
    performedAge: qty,
  },
  AllergyIntolerance: {
    code: concept,
    clinicalStatus: concept,
    verificationStatus: concept,
    recordedDate: true,
    reaction: { manifestation: concept, severity: true },
  },
  Immunization: {
    vaccineCode: concept,
    status: true,
    occurrenceDateTime: true,
    occurrenceString: true,
    doseQuantity: qty,
    statusReason: concept,
  },
  Encounter: {
    class: coding,
    type: concept,
    status: true,
    period,
    reasonCode: concept,
    location: { location: display },
    serviceProvider: display,
    participant: { individual: display },
  },
  CarePlan: {
    title: true,
    category: concept,
    intent: true,
    status: true,
    period,
    created: true,
    description: true,
    activity: {
      detail: {
        description: true,
        code: concept,
        status: true,
        doNotPerform: true,
        scheduledString: true,
        scheduledPeriod: period,
        scheduledTiming: { code: concept },
      },
    },
  },
};
function copyFields(source: unknown, schema: Schema): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!source || typeof source !== "object") return out;
  for (const [key, rule] of Object.entries(schema)) {
    const v = (source as Record<string, unknown>)[key];
    if (v === undefined || v === null) continue;
    if (rule === true) {
      if (["string", "number", "boolean"].includes(typeof v)) out[key] = v;
      continue;
    }
    if (Array.isArray(v)) {
      const items = v
        .map((x) => copyFields(x, rule))
        .filter((x) => Object.keys(x).length);
      if (items.length) out[key] = items;
    } else {
      const nested = copyFields(v, rule);
      if (Object.keys(nested).length) out[key] = nested;
    }
  }
  return out;
}
function hasModifier(v: unknown): boolean {
  if (!v || typeof v !== "object") return false;
  return Object.entries(v).some(
    ([k, x]) =>
      (k === "modifierExtension" && Array.isArray(x) && x.length > 0) ||
      hasModifier(x),
  );
}
function medicationCode(r: F.MedicationRequest) {
  const ref = r.medicationReference?.reference;
  if (ref?.startsWith("#")) {
    const m = r.contained?.find(
      (x) => "#" + x.id === ref && x.resourceType === "Medication",
    ) as F.Medication | undefined;
    return m?.code;
  }
}
export function canProject(r: Clinical) {
  if (hasModifier(r)) return false;
  if (r.resourceType === "MedicationRequest")
    return !!(
      r.medicationCodeableConcept ||
      r.medicationReference?.display ||
      medicationCode(r)
    );
  if (
    r.resourceType === "Observation" &&
    (r.valueSampledData || r.component?.some((c) => c.valueSampledData))
  )
    return false;
  return true;
}
function project(
  r: Clinical,
  patientId: string,
  subject: F.Reference,
): Clinical {
  const kind = r.resourceType;
  const ref = ("patient" in r ? r.patient : r.subject)?.reference;
  if (
    !canProject(r) ||
    !ref ||
    !(
      ref === "Patient/" + patientId || ref === issuer + "/Patient/" + patientId
    )
  )
    throw Error("Selection needs review");
  const out = copyFields(r, schemas[kind]);
  if (
    kind === "MedicationRequest" &&
    !r.medicationCodeableConcept &&
    medicationCode(r)
  ) {
    out.medicationCodeableConcept = copyFields(medicationCode(r), concept);
    delete out.medicationReference;
  }
  return {
    ...out,
    resourceType: kind,
    id: r.id,
    [["AllergyIntolerance", "Immunization"].includes(kind)
      ? "patient"
      : "subject"]: subject,
  } as unknown as Clinical;
}
type DocumentResource =
  | Clinical
  | F.Patient
  | F.Composition
  | F.Questionnaire
  | F.QuestionnaireResponse;
type Entry = { fullUrl: string; resource: DocumentResource };
export type Document = Omit<F.Bundle, "entry"> & { entry: Entry[] };
type Rows = { key: string; title: string; source: string; details: Field[] };
const urn = () => "urn:uuid:" + crypto.randomUUID();
export function createDocument(
  id: string,
  name: string,
  records: Clinical[],
  answers: [string, Answer][],
  notes: Notes,
): Document {
  const timestamp = new Date().toISOString(),
    patientUrl = urn(),
    subject = { reference: patientUrl };
  const entries: Entry[] = [
    {
      fullUrl: patientUrl,
      resource: { resourceType: "Patient", id, name: [{ text: name }] },
    },
  ];
  const sections: F.CompositionSection[] = [];
  const clinicalRefs: F.Reference[] = [],
    reportedRefs: F.Reference[] = [];
  function response(
    question: string,
    value: string,
    date: string,
    title: string,
    order?: F.Reference,
  ) {
    const fullUrl = urn(),
      definition = urn(),
      linkId = "response";
    const questionnaire: F.Questionnaire = {
      resourceType: "Questionnaire",
      id: definition.slice(9),
      url: definition,
      status: "active",
      title,
      item: [{ linkId, text: question, type: "string" }],
    };
    const answer: F.QuestionnaireResponse = {
      resourceType: "QuestionnaireResponse",
      id: fullUrl.slice(9),
      status: "completed",
      questionnaire: definition,
      subject,
      source: subject,
      authored: date,
      item: [{ linkId, text: question, answer: [{ valueString: value }] }],
    };
    if (order) {
      questionnaire.item!.push({
        linkId: "order",
        text: "Medication order",
        type: "reference",
      });
      answer.item!.push({
        linkId: "order",
        text: "Medication order",
        answer: [{ valueReference: order }],
      });
    }
    entries.push(
      { fullUrl: definition, resource: questionnaire },
      { fullUrl, resource: answer },
    );
    reportedRefs.push({ reference: fullUrl });
  }
  for (const raw of records) {
    const clinical = project(raw, id, subject),
      fullUrl = urn(),
      ref = { reference: fullUrl };
    entries.push({ fullUrl, resource: clinical });
    clinicalRefs.push(ref);
    const review = notes[raw.resourceType + "/" + raw.id];
    if (review && raw.resourceType === "MedicationRequest")
      response(
        "Reported use",
        review.value,
        review.date,
        "Medication review",
        ref,
      );
  }
  for (const [q, a] of answers)
    response(
      q,
      a.mode === "Answered" ? a.text : a.mode,
      a.date,
      "Rehabilitation intake",
    );
  if (clinicalRefs.length)
    sections.push({ title: "Selected health records", entry: clinicalRefs });
  if (reportedRefs.length)
    sections.push({ title: "Patient-reported answers", entry: reportedRefs });
  if (!sections.length) throw Error("Select at least one entry");
  const composition: F.Composition = {
    resourceType: "Composition",
    id: crypto.randomUUID(),
    status: "final",
    type: { text: "Patient-selected rehabilitation passport" },
    subject,
    date: timestamp,
    author: [subject],
    title: "Rehabilitation passport",
    section: sections,
  };
  const doc: Document = {
    resourceType: "Bundle",
    type: "document",
    identifier: { system: "urn:ietf:rfc:3986", value: urn() },
    timestamp,
    entry: [{ fullUrl: urn(), resource: composition }, ...entries],
  };
  const { rows } = readDocument(doc);
  const esc = (v: string) =>
    v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  for (const s of sections) {
    const selected = rows.filter(
      (row) =>
        (s.title === "Selected health records") ===
        row.source.startsWith("Health record"),
    );
    s.text = {
      status: "generated",
      div:
        '<div xmlns="http://www.w3.org/1999/xhtml">' +
        selected
          .map(
            (row) =>
              "<p><b>" +
              esc(row.title) +
              "</b> · " +
              esc(row.source) +
              "</p><ul>" +
              row.details
                .map(([k, v]) => "<li>" + esc(k) + " · " + esc(v) + "</li>")
                .join("") +
              "</ul>",
          )
          .join("") +
        "</div>",
    };
  }
  return doc;
}
export function readDocument(doc: Document) {
  if (
    doc.resourceType !== "Bundle" ||
    doc.type !== "document" ||
    !Array.isArray(doc.entry)
  )
    throw Error();
  const comp = doc.entry[0]?.resource;
  if (comp?.resourceType !== "Composition") throw Error();
  const byUrl = new Map<string | undefined, DocumentResource>(
    doc.entry.map((e) => [e.fullUrl, e.resource]),
  );
  const patient = byUrl.get(comp.subject?.reference);
  if (patient?.resourceType !== "Patient" || !patient.id) throw Error();
  const rows: Rows[] = [];
  let ehrFields = 0,
    reported = 0;
  for (const section of comp.section || [])
    for (const ref of section.entry || []) {
      const r = byUrl.get(ref.reference);
      if (!r) throw Error();
      if (r.resourceType === "QuestionnaireResponse") {
        const def = byUrl.get(r.questionnaire),
          order = byUrl.get(
            r.item?.find((i) => i.linkId === "order")?.answer?.[0]
              ?.valueReference?.reference,
          );
        if (
          def?.resourceType !== "Questionnaire" ||
          r.source?.reference !== comp.subject?.reference ||
          r.subject?.reference !== comp.subject?.reference
        )
          throw Error();
        const answer = r.item?.[0],
          question = def.item?.find((q) => q.linkId === answer?.linkId)?.text;
        if (!question || !answer?.answer?.[0] || !r.authored) throw Error();
        const med = order?.resourceType === "MedicationRequest";
        rows.push({
          key: ref.reference!,
          title: med ? mapRecord(order).title : question,
          source: med
            ? "Patient-reported medication review"
            : "Patient-reported intake",
          details: [
            [med ? question : "Response", answer.answer[0].valueString || ""],
            ["Recorded", r.authored],
          ],
        });
        reported++;
      } else {
        if (!Object.hasOwn(schemas, r.resourceType)) throw Error();
        const item = mapRecord(r as Clinical);
        const details: Field[] = [
          [item.dateLabel, item.date || "Date unknown"],
          ["Recorded status", item.status],
        ];
        if (item.summary) details.push(["Recorded information", item.summary]);
        details.push(...item.fields.filter(([k]) => k !== "Source update"));
        if (r.resourceType === "MedicationRequest" && r.doNotPerform)
          details.push(["Order qualifier", "Do not perform"]);
        rows.push({
          key: item.key,
          title: item.title,
          source: "Health record · " + item.kind,
          details,
        });
        // Count distinct source leaf fields, excluding technical IDs, patient links and type discriminators.
        const clinical = r as unknown as Record<string, unknown>;
        function countLeaves(v: unknown): number {
          return v && typeof v === "object"
            ? Object.values(v).reduce<number>((n, x) => n + countLeaves(x), 0)
            : 1;
        }
        for (const [k, v] of Object.entries(clinical))
          if (!["resourceType", "id", "subject", "patient"].includes(k))
            ehrFields += countLeaves(v);
      }
    }
  return {
    id: patient.id,
    name: patient.name?.[0]?.text || "Name unavailable",
    rows,
    ehrFields,
    reported,
  };
}
