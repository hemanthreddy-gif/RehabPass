# RehabPass

## Requirement 1 — Working app and clear purpose

[Open the RehabPass patient demo](https://rehabpass.vercel.app/launch.html)

**Who it is for.** RehabPass is a SMART on FHIR R4 app for patients preparing for their first rehabilitation visit. The demo uses synthetic patient records from SMART Health IT.

**The intake problem.** Patients are often asked to copy prescriptions and past measurements onto a new intake form. Those records can help a therapist prepare, but they leave questions only the patient can answer, such as “Are you taking this medication?” and “What would you like to be able to do?”

**What the patient can do.** The course starter offers a patient summary and QR sharing. RehabPass adds dated comparisons, medication review alongside the original order, rehabilitation questions and a preview of each entry selected for sharing. For example, Adolfo Marquardt can bring a recorded blood pressure reading, mark a prescription as **Unsure**, add a walking goal and leave another prescription out. His therapist can open the selected passport with a SMART Health Link and a separate passcode. [Course starter](https://github.com/samoanGuy7/Smart-App) · [Application navigation](src/main.tsx)

## Launch the demonstration

1. Open [RehabPass](https://rehabpass.vercel.app/launch.html) and choose **Sign in to your passport**. The SMART Health IT R4 sandbox, patient standalone mode and callback are preconfigured.
2. In the SMART Health IT patient directory, search by name and press **Enter**, or use **Next** to browse the available R4 synthetic patients. For the HL7 demo, search **Marquardt** or **Considine**, check **Adolfo Marquardt** or **Alden Considine**, and choose **OK**. Confirm the name on the course login screen, choose **Login**, then **Approve**. The same patient's name and record coverage appear on **Overview**.
3. Under **Records → Vital signs**, inspect a dated reading and switch between chart and table. Open an order in **Medication review** and mark it **Unsure**. Enter a walking goal in **My rehab**.
4. In **Share**, select the reading, reviewed prescription and goal. Leave a second prescription unchecked. Choose **Preview selected entries**, inspect the document, choose an expiry and select **Encrypt and create link**.
5. Copy the link into a separate private browser window and enter the passcode separately. Compare the recipient's view with the preview. Revoke the share in the patient window and try reopening it as the recipient. Sign out when finished.
6. **Share by QR code.** As an alternative to copying the link in step 5, show the recipient the QR code under **Shares this session** while the share is active. The recipient scans the code, opens the link, enters the passcode you provide separately and selects **Open passport** to view only the records and answers you chose.

```mermaid
flowchart LR
    S[SMART Health IT R4] <-->|Authorized patient reads| P[Patient browser]
    P --> V[Select records and review the passport]
    V -->|Encrypt approved snapshot| H[Private share storage]
    P -->|Link and separate passcode| R[Recipient browser]
    H -->|Encrypted file after access checks| R
    R --> D[Decrypt and display read-only passport]
```

## Requirement 2 — FHIR retrieval and use

After approval, the app reads `GET Patient/{token.patient}` and checks the returned identity. For each of the eight clinical types it requests `GET {type}?patient={id}&_count=250`. It follows same-service pagination, checks each entry's patient reference, removes duplicates and labels incomplete sections. The counts below came from separate authorized synthetic sessions. [Authorized Patient read](src/smart/authorize.mjs) · [Search and pagination](src/smart/search.mjs) · [Record mapping](src/records.ts)

| Resource | Patient relationship and use | Adolfo | Alden |
|---|---|---:|---:|
| Patient | Exact ID establishes identity | 1 | 1 |
| Observation | `subject` links dated vitals, labs and assessments | 106 | 185 |
| MedicationRequest | `subject` links orders for medication review | 7 | 2 |
| Condition | `subject` links conditions and verification status | 7 | 8 |
| Procedure | `subject` links procedure history and timing | 24 | 8 |
| AllergyIntolerance | `patient` links substances and recorded reactions | 1 | 2 |
| Immunization | `patient` links vaccines and administration status | 13 | 13 |
| Encounter | `subject` links visits and recorded reasons | 22 | 21 |
| CarePlan | `subject` links care activities and follow-up | 5 | 3 |

## Requirement 3 — SMART workflow and settings

| Component | Deployed implementation |
|---|---|
| Launch type | Patient standalone. The patient starts in RehabPass. The configured issuer supplies the course login screen. The token response supplies patient context. |
| FHIR base and discovery | The SDK reads `{iss}/.well-known/smart-configuration` for the authorization and token endpoints. [Exact deployed FHIR base](https://launch.smarthealthit.org/v/r4/sim/WzMsIiIsIiIsIkFVVE8iLDAsMCwwLCIiLCJodHRwczovL3JlaGFicGFzcy52ZXJjZWwuYXBwL2luZGV4Lmh0bWwiLCJyZWhhYnBhc3MtcGhhc2UxIiwiIiwiIiwiIiwiIiwwLDIsIiJd/fhir) · [Discovery document](https://launch.smarthealthit.org/v/r4/sim/WzMsIiIsIiIsIkFVVE8iLDAsMCwwLCIiLCJodHRwczovL3JlaGFicGFzcy52ZXJjZWwuYXBwL2luZGV4Lmh0bWwiLCJyZWhhYnBhc3MtcGhhc2UxIiwiIiwiIiwiIiwiIiwwLDIsIiJd/fhir/.well-known/smart-configuration) |
| Client ID | `rehabpass-phase1` identifies the public browser client. Access requires the patient's authorization. |
| Scopes | `launch/patient` requests patient context. `patient/Patient.r` permits the identity read. Each `.rs` scope permits read and search for the named clinical type. Both tested patients granted the requested scopes. A restricted grant can limit section coverage. |
| Redirect URI | `https://rehabpass.vercel.app/index.html` is the exact HTTPS callback configured for the simulator. |
| Start authorization | `FHIR.oauth2.authorize()` starts a fresh session with state and required PKCE. The authorization request carries an S256 challenge. |
| Complete authorization | The callback checks the saved state, verifier, issuer and redirect. `FHIR.oauth2.ready()` exchanges the authorization code with its verifier. The SDK attaches the bearer token to the Patient read before the app loads clinical sections. |

```text
launch/patient patient/Patient.r patient/Observation.rs patient/MedicationRequest.rs patient/Condition.rs patient/Procedure.rs patient/AllergyIntolerance.rs patient/Immunization.rs patient/Encounter.rs patient/CarePlan.rs
```

The embedded directory passes the selected synthetic ID to RehabPass. The course login and approval still determine access. RehabPass checks that the patient in the token and the authorized Patient read match the directory selection. [Patient directory](src/patient-picker.tsx) · [SMART configuration](src/smart/config.mjs) · [Launch and callback](src/smart/authorize.mjs)

## Requirement 4 — Accurate and understandable information

Adolfo's overview showed **123 / 84.2 mmHg on 9 June 2020** and **126 / 76.5 mmHg on 4 June 2019**. Both blood pressure components come from the same panel. The chart compares compatible units and offers a dated table. The app preserves the order's recorded status when the patient adds a dated medication review.

Neither test patient returned a matching mobility assessment, so the intake asks how the patient walks today. An empty allergy search is labelled “No allergy records returned.” Denied, unavailable and incomplete searches have their own states. Incomplete sections are excluded from sharing. [Clinical views](src/components.tsx) · [Record-handling tests](tests/records.test.mjs)

## Requirement 5 — Responsible development

The demonstration uses synthetic course records, read-only SMART scopes and separately labelled patient-reported answers. Clinical reads go directly from the authorized browser to the FHIR service. Sign-out clears session data and offers to revoke active shares. The app neither writes intake answers to the EHR nor determines fitness for therapy.

The browser encrypts the approved snapshot before upload. The private sharing service retains the encrypted file and the information needed to verify the passcode, enforce expiry and revoke access. The storage credential stays on the server. A recipient can keep a copy already opened. When recording, mask the QR and passcode and keep callback URLs, tokens and working links out of view. [Sharing routes](server/routes.mjs) · [Private storage](server/private-store.mjs)

## Requirement 6 — Patient-facing Kill the Clipboard

The therapist receives a read-only FHIR document containing the selected clinical entries and attributed questionnaire responses. The patient enters a goal once and reuses the recorded reading and prescription. The preview and recipient use the same document renderer. A separate passcode is required to open the SMART Health Link.

Two-patient testing checked the complete decrypted document against the preview, including absence of the excluded prescription. QR decoding with a virtual camera, passcode rejection, altered-content rejection, expiry and revocation were tested. A physical phone scan, third-party viewer interoperability and IPS conformance remain open. [Snapshot builder](src/share-document.ts) · [Document renderer](src/document-view.tsx) · [Sharing verification](tests/sharing.browser.mjs)

## Run locally

Use Node 24 and npm. Run `npm ci`, `npm test`, then `npm start`. Open [the local patient entry](https://127.0.0.1:47231/launch.html). The desktop server uses a temporary local HTTPS certificate.

With that server stopped, `npm run verify:records` and `npm run verify:sharing` exercise both synthetic patients in Chrome. These checks require internet access to the course service. They write sanitized results under the ignored `test-results/` directory.
