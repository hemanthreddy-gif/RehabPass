import type * as F from "fhir/r4";

export type Clinical =
  | F.Observation
  | F.MedicationRequest
  | F.Condition
  | F.Procedure
  | F.AllergyIntolerance
  | F.Immunization
  | F.Encounter
  | F.CarePlan;
export type Kind = Clinical["resourceType"];
export type Section = {
  state: string;
  count: number;
  excluded: number;
  duplicates: number;
  resources: Map<string, Clinical>;
};
export type Sections = Partial<Record<Kind, Section>>;
export type Module =
  | "Overview"
  | "Vital signs"
  | "Lab results"
  | "Medication review"
  | "Conditions & procedures"
  | "Allergies"
  | "Immunizations"
  | "Visits"
  | "My rehab"
  | "Timeline"
  | "Digital passport";
export const modules: Module[] = [
  "Overview",
  "Vital signs",
  "Lab results",
  "Medication review",
  "Conditions & procedures",
  "Allergies",
  "Immunizations",
  "Visits",
  "My rehab",
  "Timeline",
  "Digital passport",
];
export type Field = [string, string];
export type Point = {
  label: string;
  key: string;
  numeric: number;
  unit: string;
};
export type Item = {
  key: string;
  kind: Kind;
  module: Module;
  title: string;
  date?: string;
  dateLabel: string;
  status: string;
  summary: string;
  overviewValue?: string;
  fields: Field[];
  group?: string;
  points: Point[];
  eligible: boolean;
};
export const missing = "Not recorded";
export function concept(c?: F.CodeableConcept) {
  return (
    c?.text ||
    c?.coding?.find((x) => x.display)?.display ||
    c?.coding?.find((x) => x.code)?.code ||
    ""
  );
}
const refs = (r?: F.Reference) => r?.display || r?.reference || "";
const join = (v?: (string | undefined)[]) =>
  v?.filter(Boolean).join(" · ") || "";
const period = (p?: F.Period) =>
  p ? [p.start || "Start unknown", p.end || "End unknown"].join(" – ") : "";
const q = (v?: F.Quantity) =>
  v?.value == null
    ? ""
    : (v.comparator || "") +
      v.value +
      (v.unit || v.code ? " " + (v.unit || v.code) : "");
const range = (r?: F.Range) =>
  r ? join([r.low && "Low " + q(r.low), r.high && "High " + q(r.high)]) : "";
function add(fields: Field[], label: string, value?: string) {
  if (value) fields.push([label, value]);
}
export function dateText(value?: string) {
  if (!value) return "Date unknown";
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const day = new Date(value.slice(0, 10) + "T12:00:00Z");
  return Number.isNaN(+day)
    ? value
    : day.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}
export function age(birth?: string, today = new Date()) {
  if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return;
  const [y, m, d] = birth.split("-").map(Number);
  const v =
    today.getFullYear() -
    y -
    Number(
      today.getMonth() + 1 < m ||
        (today.getMonth() + 1 === m && today.getDate() < d),
    );
  return v >= 0 ? v : undefined;
}
export function elapsedDays(date?: string, today = new Date()) {
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return "";
  const day = Date.parse(date.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(day)) return "";
  const count = Math.round(
    (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - day) /
      86400000,
  );
  if (count === 0) return "Today";
  if (count < 0) return "Future date in source";
  return count + " " + (count === 1 ? "day" : "days") + " ago";
}
export const confirmed = (status: string) =>
  ["final", "amended", "corrected"].includes(status);
export const vitalNames: Record<string, string> = {
  "85354-9": "Blood pressure",
  "55284-4": "Blood pressure",
  "8480-6": "Systolic blood pressure",
  "8462-4": "Diastolic blood pressure",
  "8867-4": "Heart rate",
  "9279-1": "Respiratory rate",
  "2708-6": "Oxygen saturation",
  "59408-5": "Oxygen saturation",
  "8310-5": "Body temperature",
  "8302-2": "Height",
  "8306-3": "Height",
  "29463-7": "Weight",
  "3141-9": "Weight",
  "39156-5": "Body mass index",
};
function loinc(c?: F.CodeableConcept) {
  return c?.coding?.find((x) => x.system === "http://loinc.org")?.code || "";
}
function result(v: F.ObservationComponent | F.Observation) {
  return (
    q(v.valueQuantity) ||
    v.valueString ||
    concept(v.valueCodeableConcept) ||
    (v.valueBoolean !== undefined ? String(v.valueBoolean) : "") ||
    (v.valueInteger != null ? String(v.valueInteger) : "") ||
    range(v.valueRange) ||
    period(v.valuePeriod) ||
    v.valueDateTime ||
    v.valueTime ||
    (v.valueRatio
      ? q(v.valueRatio.numerator) + " / " + q(v.valueRatio.denominator)
      : "") ||
    (v.valueSampledData ? "Sampled data recorded" : "") ||
    concept(v.dataAbsentReason)
  );
}
function measureName(c: F.CodeableConcept) {
  return vitalNames[loinc(c)] || concept(c) || "Unnamed measurement";
}
function point(component: F.ObservationComponent | F.Observation) {
  const v = component.valueQuantity,
    c = component.code.coding?.find((c) => c.system && c.code);
  if (
    !c ||
    v?.value == null ||
    !Number.isFinite(v.value) ||
    v.comparator ||
    (!v.unit && !v.code) ||
    component.modifierExtension?.length ||
    v.extension?.length
  )
    return;
  return {
    label: measureName(component.code),
    key: JSON.stringify([c.system, c.code, v.system || "", v.code || v.unit]),
    numeric: v.value,
    unit: v.unit || v.code || "",
  };
}
function observation(r: F.Observation, item: Item) {
  const cats =
    r.category
      ?.flatMap((c) => c.coding || [])
      .filter(
        (c) =>
          c.system ===
          "http://terminology.hl7.org/CodeSystem/observation-category",
      )
      .map((c) => c.code) || [];
  item.module = cats.includes("vital-signs")
    ? "Vital signs"
    : cats.includes("laboratory")
      ? "Lab results"
      : "My rehab";
  item.title = measureName(r.code);
  item.date =
    r.effectiveDateTime || r.effectiveInstant || r.effectivePeriod?.start;
  item.dateLabel = "Measured";
  item.status = r.status || missing;
  const components = r.component || [];
  const compact = (n: number) => Number(n.toPrecision(3)).toString();
  const scalar = point(r);
  if (scalar && !components.length) item.overviewValue = compact(scalar.numeric) + " " + scalar.unit;
  if (["85354-9","55284-4"].includes(loinc(r.code)) && components.length === 2) {
    const systolic = components.find(c => loinc(c.code) === "8480-6");
    const diastolic = components.find(c => loinc(c.code) === "8462-4");
    const upper = systolic && point(systolic), lower = diastolic && point(diastolic);
    if (upper && lower && upper.unit === lower.unit &&
      systolic?.valueQuantity?.system === diastolic?.valueQuantity?.system &&
      systolic?.valueQuantity?.code === diastolic?.valueQuantity?.code) {
      item.overviewValue = compact(upper.numeric) + " / " + compact(lower.numeric) + " " +
        (upper.unit === "mm[Hg]" ? "mmHg" : upper.unit);
    }
  }
  item.summary =
    result(r) ||
    components
      .map((c) => measureName(c.code) + " " + (result(c) || missing))
      .join(" · ") ||
    "Value unavailable";
  for (const c of [r, ...components]) {
    const label = measureName(c.code);
    if (c !== r) add(item.fields, label, result(c) || missing);
    for (const ref of c.referenceRange || [])
      add(
        item.fields,
        label + " · source range",
        join([
          ref.text,
          range(ref),
          concept(ref.type),
          join(ref.appliesTo?.map(concept)),
          range(ref.age),
        ]),
      );
    add(
      item.fields,
      label + " · recorded flag",
      join(c.interpretation?.map(concept)),
    );
    const p = point(c);
    if (
      p &&
      confirmed(item.status) &&
      item.date &&
      !r.modifierExtension?.length
    )
      item.points.push(p);
  }
  add(item.fields, "Observation period", period(r.effectivePeriod));
  add(item.fields, "Issued", r.issued);
  add(
    item.fields,
    "Source code",
    r.code.coding
      ?.map((c) => [c.system, c.code].filter(Boolean).join(" "))
      .join(" · "),
  );
  add(item.fields, "Source category", join(r.category?.map(concept)));
  const code = loinc(r.code);
  if (["2339-0", "2345-7"].includes(code))
    add(
      item.fields,
      "About this test",
      "Measures the amount of glucose in the blood.",
    );
  if (code === "4548-4")
    add(
      item.fields,
      "About this test",
      "Reflects average blood glucose over the past two to three months.",
    );
  if (item.module === "My rehab") {
    item.group = /walking|gait|mobility|ambulation/i.test(item.title)
      ? "Mobility assessments"
      : /stroke scale|NIHSS|barthel|functional independence/i.test(item.title)
        ? "Recorded assessments"
        : "Other observations";
  }
}
export function mapRecord(r: Clinical): Item {
  const item: Item = {
    key: r.resourceType + "/" + r.id,
    kind: r.resourceType,
    module: "Timeline",
    title: "",
    dateLabel: "Recorded",
    status: missing,
    summary: "",
    fields: [],
    points: [],
    eligible: !r.modifierExtension?.length,
  };
  const f = item.fields;
  switch (r.resourceType) {
    case "Observation":
      observation(r, item);
      break;
    case "MedicationRequest": {
      item.module = "Medication review";
      const ref = r.medicationReference;
      const contained = ref?.reference?.startsWith("#")
        ? (r.contained?.find(
            (x) =>
              "#" + x.id === ref.reference && x.resourceType === "Medication",
          ) as F.Medication | undefined)
        : undefined;
      item.title =
        concept(r.medicationCodeableConcept) ||
        concept(contained?.code) ||
        ref?.display ||
        (ref
          ? "Unresolved medication reference"
          : "Medication name unavailable");
      item.date = r.authoredOn;
      item.dateLabel = "Ordered";
      item.status = r.status;
      item.summary = join(
        r.dosageInstruction?.map(
          (d) =>
            d.text ||
            join([
              concept(d.route),
              join(
                d.doseAndRate?.map(
                  (x) => q(x.doseQuantity) || range(x.doseRange),
                ),
              ),
              concept(d.timing?.code),
            ]),
        ),
      );
      add(f, "Instructions", item.summary || missing);
      add(f, "Prescriber", refs(r.requester) || missing);
      add(f, "Order intent", r.intent);
      add(f, "Dispense validity", period(r.dispenseRequest?.validityPeriod));
      break;
    }
    case "Condition": {
      item.module = "Conditions & procedures";
      item.title = concept(r.code) || "Condition";
      item.date = r.onsetDateTime || r.onsetPeriod?.start || r.recordedDate;
      item.dateLabel =
        r.onsetDateTime || r.onsetPeriod?.start ? "Onset" : "Recorded";
      item.status = concept(r.clinicalStatus) || missing;
      const clinical = r.clinicalStatus?.coding?.find(
        (c) =>
          c.system ===
          "http://terminology.hl7.org/CodeSystem/condition-clinical",
      )?.code;
      const verification =
        r.verificationStatus?.coding?.map((c) => c.code) || [];
      item.group = verification.some((c) =>
        [
          "refuted",
          "entered-in-error",
          "provisional",
          "differential",
          "unconfirmed",
        ].includes(c || ""),
      )
        ? "Uncertain or disputed conditions"
        : ["active", "recurrence", "relapse"].includes(clinical || "")
          ? "Active conditions"
          : clinical === "resolved"
            ? "Resolved conditions"
            : "Other or unknown condition status";
      add(f, "Verification", concept(r.verificationStatus) || missing);
      add(
        f,
        "Onset",
        r.onsetDateTime ||
          period(r.onsetPeriod) ||
          r.onsetString ||
          q(r.onsetAge) ||
          range(r.onsetRange),
      );
      add(
        f,
        "Abatement",
        r.abatementDateTime ||
          period(r.abatementPeriod) ||
          r.abatementString ||
          q(r.abatementAge) ||
          range(r.abatementRange),
      );
      break;
    }
    case "Procedure":
      item.module = "Conditions & procedures";
      item.group = "Procedures";
      item.title = concept(r.code) || "Procedure";
      item.date = r.performedDateTime || r.performedPeriod?.start;
      item.dateLabel = "Procedure date";
      item.status = r.status || missing;
      add(
        f,
        "Recorded timing",
        r.performedDateTime ||
          period(r.performedPeriod) ||
          r.performedString ||
          q(r.performedAge),
      );
      break;
    case "AllergyIntolerance":
      item.module = "Allergies";
      item.title = concept(r.code) || "Allergen unavailable";
      item.date = r.recordedDate;
      item.status = concept(r.verificationStatus) || missing;
      item.group = r.code?.coding?.some(
        (c) =>
          c.system === "http://snomed.info/sct" &&
          ["716186003", "409137002", "429625007", "428197003"].includes(
            c.code || "",
          ),
      )
        ? "Explicit negative documentation"
        : "Allergy records";
      add(f, "Clinical status", concept(r.clinicalStatus) || missing);
      for (const reaction of r.reaction || []) {
        add(f, "Reaction", join(reaction.manifestation.map(concept)));
        add(f, "Recorded severity", reaction.severity || missing);
      }
      if (!r.reaction?.length) add(f, "Reaction and severity", missing);
      break;
    case "Immunization":
      item.module = "Immunizations";
      item.title = concept(r.vaccineCode) || "Vaccine";
      item.date = r.occurrenceDateTime;
      item.dateLabel = "Occurrence";
      item.status = r.status;
      item.group =
        r.status === "completed"
          ? "Administered"
          : r.status === "not-done"
            ? "Not given"
            : "Other status";
      add(
        f,
        "Recorded occurrence",
        r.occurrenceDateTime || r.occurrenceString || missing,
      );
      add(f, "Dose", q(r.doseQuantity) || missing);
      add(f, "Reason", concept(r.statusReason));
      break;
    case "Encounter":
      item.module = "Visits";
      item.title = join(r.type?.map(concept)) || r.class?.display || "Visit";
      item.date = r.period?.start;
      item.dateLabel = "Visit start";
      item.status = r.status;
      add(f, "Visit period", period(r.period) || missing);
      add(
        f,
        "Location",
        join(r.location?.map((l) => refs(l.location))) || missing,
      );
      add(
        f,
        "Reason",
        join([
          join(r.reasonCode?.map(concept)),
          join(r.reasonReference?.map(refs)),
        ]) || missing,
      );
      add(
        f,
        "Provider",
        join([
          refs(r.serviceProvider),
          join(r.participant?.map((p) => refs(p.individual))),
        ]) || missing,
      );
      break;
    case "CarePlan":
      item.module = "My rehab";
      item.group = "Care plans";
      item.title = r.title || join(r.category?.map(concept)) || "Care plan";
      item.date = r.period?.start || r.created;
      item.dateLabel = r.period?.start ? "Plan start" : "Plan created";
      item.status = r.status;
      add(f, "Plan period", period(r.period) || missing);
      add(f, "Description", r.description);
      add(f, "Goals referenced", join(r.goal?.map(refs)));
      for (const a of r.activity || []) {
        add(
          f,
          "Activity",
          join([
            a.detail?.description,
            concept(a.detail?.code),
            a.detail?.status,
            refs(a.reference),
          ]) || missing,
        );
        add(
          f,
          "Activity schedule",
          a.detail?.scheduledString ||
            period(a.detail?.scheduledPeriod) ||
            concept(a.detail?.scheduledTiming?.code),
        );
        if (
          a.reference?.type === "Appointment" ||
          a.reference?.reference?.match(/(?:^|\/)Appointment\//)
        )
          add(
            f,
            "Referenced appointment (details unconfirmed)",
            refs(a.reference),
          );
      }
      break;
  }
  add(f, "Source update", r.meta?.lastUpdated);
  if (r.modifierExtension?.length) {
    item.eligible = false;
    item.points = [];
    add(f, "Review needed", "Additional source qualifiers need review.");
  }
  return item;
}
export function ordered(items: Item[]) {
  const rank = (i: Item) => {
    const t = Date.parse(i.date || "");
    return Number.isFinite(t) ? t : -Infinity;
  };
  return [...items].sort(
    (a, b) => rank(b) - rank(a) || a.key.localeCompare(b.key),
  );
}
export function previousReading(reading: Item, orderedVitals: Item[]) {
  if (!reading.points.length || !reading.date) return;
  const keys = reading.points
    .map((p) => p.key)
    .sort()
    .join("|");
  return orderedVitals.find(
    (r) =>
      r.date &&
      Date.parse(r.date) < Date.parse(reading.date!) &&
      r.title === reading.title &&
      r.points.length === reading.points.length &&
      r.points
        .map((p) => p.key)
        .sort()
        .join("|") === keys,
  );
}
