// The course starter's patient-standalone simulation, with patient selection enabled.
// Vite pins the deployed callback at build time. Standalone Node checks use loopback.
export const origin = typeof __REHABPASS_ORIGIN__ === "string"
  ? __REHABPASS_ORIGIN__ : "https://127.0.0.1:47231";
export const clientId = "rehabpass-phase1";
export function issuerFor(appOrigin) {
  // An empty patient field lets the course simulator provide its full patient picker.
  const options = [3, "", "", "AUTO", 0, 0, 0, "", appOrigin + "/index.html", clientId, "", "", "", "", 0, 2, ""];
  return "https://launch.smarthealthit.org/v/r4/sim/" +
    btoa(JSON.stringify(options)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_") + "/fhir";
}
export const issuer = issuerFor(origin);
export const kinds = ["Observation", "MedicationRequest", "Condition", "Procedure",
  "AllergyIntolerance", "Immunization", "Encounter", "CarePlan"];
export const scope = ["launch/patient", "patient/Patient.r", ...kinds.map(k => "patient/" + k + ".rs")].join(" ");
