# RehabPass

A patient preparing for a first rehabilitation visit can bring a dated reading, a medication question and a walking goal to the therapist in one read-only passport. The patient chooses each entry and can withdraw access after the visit. This course demonstration uses synthetic SMART Health IT R4 records.

## Start here

1. Open [the public RehabPass sign-in page](https://rehabpass.vercel.app/launch.html) in a fresh browser window. Choose **Sign in to your passport**.
2. Select **Adolfo Marquardt** or **Alden Considine** on the course login page. Choose **Login**, then **Approve**. The overview must show the same patient's name. If access is denied or the session expires, return to the sign-in page.
3. Open **Records → Vital signs**, select a measurement and switch between **Chart** and **Table**. Open **Medication review** and expand an order. Mark it **Unsure** to flag a question for the visit.
4. In **My rehab**, answer **My walking or rehabilitation goal** once. In **Share**, select one vital, one reviewed prescription and the goal. Select a second prescription and then remove it. Choose **Preview selected entries**. Compare the listed sources and expand **Exact FHIR document**.
5. Choose an expiry and **Encrypt and create link**. Copy the recipient link into a separate private window and enter the passcode separately. Compare the result with the preview. In the patient window, **Revoke share**, then reopen the link in the recipient window. Sign out when finished. A physical phone scan remains open.

## 1. Working app and purpose

The course starter already supports patient sign-in, a clinical summary, encrypted sharing and a QR code. RehabPass adds dated trends, medication review alongside the original order, questions about missing rehabilitation information, and item-level consent with an exact recipient preview. The SDK handles SMART protocol operations. RehabPass implements patient-reference checks, clinical mapping, intake, preview, the recipient interface and share management. [Starter launch](https://github.com/samoanGuy7/Smart-App/blob/main/launch.html) · [Starter summary and sharing](https://github.com/samoanGuy7/Smart-App/blob/main/index.html)

The eleven views are Overview, Vital signs, Lab results, Medication review, Conditions and procedures, Allergies, Immunizations, Visits, My rehabilitation, Timeline and Digital passport. Chart values are available in tables and the timeline opens source details. [Record views](src/components.tsx) · [Application navigation](src/main.tsx)

```mermaid
flowchart LR
    P[Patient browser] <-->|SMART approval and patient-bound reads| S[SMART Health IT R4]
    P --> V[Selected records and patient answers]
    V --> E[Preview and encrypt in browser]
    E -->|Encrypted snapshot| H[Vercel function and private Blob storage]
    E -->|Link and separate passcode| R[Recipient browser]
    R <-->|Manifest and single-use encrypted file| H
    R --> D[Decrypt and display read-only passport]
```

## 2. FHIR retrieval and use

After an authorized Patient read, the app requests each of the eight search types with `?patient={id}&_count=250`. It follows same-service next-page links, checks each resource's type and patient reference, deduplicates IDs and marks an incomplete result. A search limited by access or interrupted paging cannot silently contribute to a share. [Authorized read](phase1/smart.mjs) · [Search and paging](phase1/search.mjs) · [Mappings](src/records.ts)

| R4 resource | Relationship and use | Adolfo | Alden |
|---|---|---:|---:|
| Patient | Read by exact token patient ID. Establish identity. | 1 | 1 |
| Observation | subject. Display dated vitals, labs and assessments. | 106 | 185 |
| MedicationRequest | subject. Inspect the original order and compare the patient's account. | 7 | 2 |
| Condition | subject. Separate status and verification. | 7 | 8 |
| Procedure | subject. Display recorded timing and status. | 24 | 8 |
| AllergyIntolerance | patient. Show the substance, reactions and verification. | 1 | 2 |
| Immunization | patient. Distinguish administered and not-given doses. | 13 | 13 |
| Encounter | subject. Display dated visits and reasons when available. | 22 | 21 |
| CarePlan | subject. Display activities and recorded follow-up information. | 5 | 3 |

Counts describe these two synthetic sessions. A BP panel supplies its own component codes, values and units. Comparable dated panels feed the chart and table. A MedicationRequest supplies its order status and authored date. A patient's dated review is stored separately and can accompany that order in the passport. [Two-patient evidence](phase4/deployed-records.json)

## 3. SMART workflow and settings

| Setting | What to show in the code walkthrough |
|---|---|
| Launch | Patient standalone. RehabPass starts sign-in. The simulator's picker lists candidate accounts. The token response supplies the patient ID used for reads. |
| FHIR base and discovery | `issuerFor(origin)` constructs the configured SMART Health IT R4 simulation URL, including the exact callback and public client ID. The SDK reads `{iss}/.well-known/smart-configuration` to discover the authorization and token endpoints. Print the exact deployed base with the command below. |
| Public client | `rehabpass-phase1`. The identifier is public. Authorization and a valid patient token are required to read the record. |
| Scopes | `launch/patient` requests context. `patient/Patient.r` allows identity reads. Each `.rs` scope allows read and search for its named row in the table above. The app requests neither write access, offline access nor OIDC identity. |
| Redirect URI | `https://rehabpass.vercel.app/index.html`. The simulator and the browser use this exact return address. |
| Start | `FHIR.oauth2.authorize()` requests the scopes with a fresh state value and required PKCE. At approval, the browser receives a one-time code and state. |
| Complete | The callback checks saved state, issuer, verifier and redirect URI. `FHIR.oauth2.ready()` exchanges the code and verifier for the token. The SDK attaches the bearer token to the first Patient read. A missing context, token or mismatched identity stops the workflow. |

```text
launch/patient patient/Patient.r patient/Observation.rs patient/MedicationRequest.rs patient/Condition.rs patient/Procedure.rs patient/AllergyIntolerance.rs patient/Immunization.rs patient/Encounter.rs patient/CarePlan.rs
```

```sh
node --input-type=module -e "import {issuerFor} from './phase1/config.mjs'; console.log(issuerFor('https://rehabpass.vercel.app'))"
```

```mermaid
sequenceDiagram
    participant P as Patient
    participant A as RehabPass browser
    participant S as SMART authorization server
    participant F as R4 service
    P->>A: Start standalone sign-in
    A->>F: Discover issuer configuration
    A->>S: Client ID, scopes, redirect, state and S256 challenge
    P->>S: Select account and approve
    S-->>A: Callback with authorization code and state
    A->>S: Exchange code with verifier
    S-->>A: Access token and patient context
    A->>F: Authorized Patient read
    F-->>A: Matching patient identity
    A->>F: Eight patient-filtered searches
```

[Exact configuration](phase1/config.mjs) · [Authorization start and callback](phase1/smart.mjs)

## 4. Accuracy and missing information

Adolfo's overview showed BP **123 / 84.2 mmHg on 9 June 2020**, with **126 / 76.5 mmHg on 4 June 2019** for comparison. Alden's showed **115 / 84.5 mmHg on 23 July 2020**, with **132 / 86.3 mmHg on 18 July 2019**. Overview values are rounded. Source details preserve the numeric value received by the SDK. Neither patient's search returned a matching mobility assessment. The intake asks how the patient walks today.

Empty allergy results are labelled as an empty search. Denial, service failure and partial retrieval have distinct states. Incompatible units and nonfinal observations are excluded from comparable trends. An old reading keeps its source date. The app cannot determine readiness for therapy. [Clinical mapping checks](phase2/records.test.mjs)

## 5. Responsible development

SMART access is read-only. The browser holds session credentials and keeps the draft and patient answers in memory. Sign-out clears local state and offers to revoke active shares. The app reads clinical records directly from the course service. Scripted goals and medication reviews used in tests are labelled patient-reported. Nothing is written back to the EHR.

The public share service stores an encrypted document plus expiry, a salted passcode verifier, hashed owner and ticket credentials, and a remaining-attempt count. Private storage lets separate server requests see the same state. Each request reads current storage and commits changes against a version. Expired access is rejected at request time. Idle private files have a one-day storage lifetime measured from their last write. A recipient can keep an already opened copy. The server's storage credential stays in the hosting environment. Evidence records status and outcomes and omits usable capabilities. [Share service](phase3/routes.mjs) · [Private hosting adapter](phase4/private-store.mjs)

## 6. Kill the Clipboard

The patient reuses a dated EHR observation and prescription, adds a medication review and walking goal once, and sees the counts of clinical source fields and patient-reported responses separately. The read-only recipient receives the selected R4 document with a Composition, minimum Patient identity, selected clinical resources and attributed QuestionnaireResponses with their definitions. Links use browser-side JWE encryption, a locally rendered QR, a separate passcode and a time-limited manifest. Later edits leave an issued snapshot intact. The clinic still confirms current function and decides how to enter information into its own record. External viewer interoperability, IPS conformance and automatic EHR import remain unverified. [Snapshot builder](src/share-document.ts) · [Sharing client](src/share-client.ts) · [Recipient](src/recipient.tsx)

## Reproduce the checks

Use Node 24, npm, Chrome and internet access to the course service. From a clean checkout run `npm ci`, `npm test`, then `npm start`. Open [the desktop sign-in page](https://127.0.0.1:47231/launch.html). Its local certificate may prompt the browser. Stop the desktop service before running `npm run verify:phase2` and `npm run verify:phase3`. Each suite starts an isolated local service and signs in again.

To test the public site, set `REHABPASS_PUBLIC_ORIGIN=https://rehabpass.vercel.app` in the build environment, run `npm run build`, then `node phase2/verify.mjs --deployed` and `node phase3/verify.mjs --deployed`. The deployed checks compare the served browser files with this build. The public expiry check uses the full 15-minute lifetime. Use a clean checkout of the tested revision. [Release evidence and remaining work](PHASE4.md) · [OBS walkthrough](phase4/recording.md)
