import FHIR from "fhirclient/browser";
import { clientId, issuer, origin, scope } from "./config.mjs";

const redirectUri = origin + "/index.html";
export function authorize() {
  sessionStorage.clear();
  if (location.search) throw Error("Unexpected launch parameters");
  return FHIR.oauth2.authorize({
    iss: issuer,
    clientId,
    scope,
    redirectUri,
    pkceMode: "required",
    stateKey: crypto.randomUUID(),
  });
}
export { search } from "./search.mjs";

export async function completeLaunch() {
  const params = new URLSearchParams(location.search);
  const saved = JSON.parse(sessionStorage.getItem(params.get("state")));
  if (
    params.has("error") ||
    !params.get("code") ||
    !saved ||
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
    !token?.access_token ||
    client.state.serverUrl !== issuer ||
    !/^[A-Za-z0-9.-]{1,64}$/.test(id || "")
  )
    throw Error();
  const patient = await client.request({
    url: "Patient/" + id,
    redirect: "error",
  });
  if (patient.resourceType !== "Patient" || patient.id !== id) throw Error();
  return { client, patient, id, token };
}
