import FHIR from "fhirclient/browser";
import { clientId, issuer, origin, scope } from "./config.mjs";

const redirectUri = origin + "/index.html";
export async function authorize(patientId) {
  sessionStorage.clear();
  if (location.search) throw Error("Unexpected launch parameters");
  if (typeof patientId !== "string" || !/^[A-Za-z0-9.-]{1,64}$/.test(patientId))
    throw Error("Choose a synthetic patient");
  const state = crypto.randomUUID();
  const url = new URL(await FHIR.oauth2.authorize({
    iss: issuer,
    clientId,
    scope,
    redirectUri,
    pkceMode: "required",
    stateKey: state,
    noRedirect: true,
  }));
  if (url.origin !== new URL(issuer).origin || url.searchParams.get("response_type") !== "code" ||
      url.searchParams.get("state") !== state || url.searchParams.get("aud") !== issuer)
    throw Error("Invalid authorization endpoint");
  // The simulator uses this ID to populate its login screen. Only its token grants record access.
  url.searchParams.set("patient", patientId);
  sessionStorage.setItem("rehabpass.selection." + state, patientId);
  location.assign(url.href);
}
export { search } from "./search.mjs";

export async function completeLaunch() {
  const params = new URLSearchParams(location.search);
  const saved = JSON.parse(sessionStorage.getItem(params.get("state")));
  const selectionKey = "rehabpass.selection." + params.get("state");
  const selectedPatient = sessionStorage.getItem(selectionKey);
  if (
    params.has("error") ||
    !params.get("code") ||
    !saved || !selectedPatient ||
    saved.key !== params.get("state") ||
    saved.serverUrl !== issuer ||
    saved.redirectUri !== redirectUri ||
    !saved.codeVerifier
  )
    throw Error();
  const client = await FHIR.oauth2.ready();
  history.replaceState(null, "", "/index.html");
  const token = client.state.tokenResponse;
  const id = token?.patient;
  if (
    !token?.access_token || id !== selectedPatient ||
    client.state.serverUrl !== issuer ||
    !/^[A-Za-z0-9.-]{1,64}$/.test(id || "")
  )
    throw Error();
  sessionStorage.removeItem(selectionKey);
  const patient = await client.request({
    url: "Patient/" + id,
    redirect: "error",
  });
  if (patient.resourceType !== "Patient" || patient.id !== id) throw Error();
  return { client, patient, id, token };
}
