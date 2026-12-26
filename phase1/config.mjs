// The course starter's patient-standalone simulation, with patient selection enabled.
// Vite pins the deployed callback at build time. Standalone Node checks use loopback.
export const origin = typeof __REHABPASS_ORIGIN__ === "string"
  ? __REHABPASS_ORIGIN__ : "https://127.0.0.1:47231";
export const clientId = "rehabpass-phase1";
// These IDs restrict only the simulator's login picker. All clinical reads use token.patient.
export const candidates = [
  "4d58465c-4703-4c36-ab8f-2f935dc4bee7", "2a89ee40-606f-4df2-9e77-80aeb1304f4f",
  "63731047-b5a9-4b05-a14b-8cf6507efc98", "39cc9d76-0952-4ded-9b39-b97d1e43b9cf", "5141700"
];
export function issuerFor(appOrigin) {
  const options = [3, candidates.join(","), "", "AUTO", 0, 0, 0, "", appOrigin + "/index.html", clientId, "", "", "", "", 0, 2, ""];
  return "https://launch.smarthealthit.org/v/r4/sim/" +
    btoa(JSON.stringify(options)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_") + "/fhir";
}
export const issuer = issuerFor(origin);
export const kinds = ["Observation", "MedicationRequest", "Condition", "Procedure",
  "AllergyIntolerance", "Immunization", "Encounter", "CarePlan"];
export const scope = ["launch/patient", "patient/Patient.r", ...kinds.map(k => "patient/" + k + ".rs")].join(" ");
