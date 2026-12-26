# RehabPass recording guide

Target **7 minutes 40 seconds** in OBS, using your microphone. The times below are rehearsal cues. Add actual YouTube timestamps to the release record after you watch the upload.

| Time | On screen | Explain in your own words |
|---|---|---|
| 0:00–0:40 · Purpose | Start on the public sign-in page. Show the README architecture diagram. | A patient can bring a dated reading and walking goal to a new therapist. The starter had a summary and QR. RehabPass adds trends, intake questions and control over individual entries. |
| 0:40–1:25 · Working launch | Sign in as Adolfo, approve access and point to his name and record coverage. | The patient starts the session. The course service simulates the login. The records belong to the patient identified after approval. Alden was tested independently. |
| 1:25–3:30 · SMART configuration and code | Open the exact release's `phase1/config.mjs` and `phase1/smart.mjs`. Show the scope table in the README. | Identify the public client, exact callback, configured FHIR base and discovery. Explain patient context and each read/search scope. Trace authorize, state, S256 challenge, the callback, verifier, token exchange, ready and the authorized Patient read. The public client ID identifies the app. The bearer token grants session access. |
| 3:30–4:30 · From request to display | Show `phase1/search.mjs` and the Observation and MedicationRequest cases in `src/records.ts`. Open Adolfo's two dated BP readings in Vital signs. Toggle Table. | Point out the patient filter, verified references, matching BP components, original units and date. Both readings are historic. A prescription records an order. Whether the person takes it needs confirmation. |
| 4:30–5:30 · Missing information | Show the medication's recorded status. Mark the patient review Unsure. Open My rehab and answer the walking goal. | Explain the actual mobility gap, the separately attributed answer and the distinction between an empty allergy search and a documented negative. The app cannot determine fitness for therapy. |
| 5:30–6:55 · Kill the Clipboard | Select one vital, one prescription and the goal. Remove another prescription. Show the preview, choose expiry and create a share. Open it in a clean recipient window. | Point to a field reused from the EHR and one answer entered once. Show that the recipient sees exactly this selection. Explain browser encryption, the private temporary copy, the link, separate passcode and limits on future access. |
| 6:55–7:40 · Responsible development | Revoke the share, reopen it in the recipient window and show the rejection. Sign out. End on the release report. | Explain synthetic records, read-only access, clinical limitations, and which cases passed. The QR camera test used a virtual camera. State that the physical phone scan remains open. |

## Record without exposing a working passport

Pre-open the code and sign out of the demo. Capture the page content and editor at a readable size. Crop out browser address bars, developer tools and notifications. In the sharing scene, put an opaque OBS source over the QR, link and passcode before creating them. Pause capture or change to a safe scene while pasting the recipient link and entering its passcode. Return to page capture after the read-only summary opens. For the exchange, show code and sanitized evidence instead of a live network inspector.

After recording, revoke demo shares and watch the entire file with audio. Upload public or unlisted on YouTube, then check it signed out. Confirm the real duration is at most 10:00 and write down the timestamps for all six sections. The official submission also requires the public application, repository and README. [Course submission page](https://confluence.hl7.org/spaces/HBC2C/pages/513542882/Submission+Form+and+Link)

## Spoken script

Use Adolfo for this take. Bracketed text is a screen cue. Pause at each action so the viewer can read it. If the course record changes, read the values and dates on screen.

### 0:00–0:40 · Why I built RehabPass

[Public entry page, then the README architecture diagram.]

“Imagine coming to a new physiotherapy clinic. They ask for a recent blood pressure reading, the medicines you take and what you want to be able to do. Two of those questions may already have answers in your record. One needs to come from you. I built RehabPass so a patient can bring those answers to a first visit and choose what the clinic receives.

“The course starter already showed a patient summary and could create a QR code. I added dated comparisons, medication review, rehabilitation questions and a preview that lets me leave individual records out.”

### 0:40–1:25 · Sign in as the patient

[Open the public sign-in page. Choose Adolfo Marquardt, Login, then Approve. Show his name and record coverage.]

“I'm starting in RehabPass myself. This is a patient standalone launch. The course's SMART Health IT R4 service asks me to select a synthetic patient and approve access. I'll use Adolfo. After approval, his name appears here, along with the sections the app could retrieve.

“The same release was tested in a separate session with Alden Considine. For example, Adolfo returned seven medication orders and Alden returned two. The person I select at login determines which record I see.”

### 1:25–3:30 · Show the seven SMART settings and steps

[Open `phase1/config.mjs`. Show the actual `issuer`, `redirectUri`, `requestedScope` and `grantedScope` in the sanitized deployed records evidence. Keep live browser network panels closed.]

“Here's the actual configuration. The FHIR base, called the issuer, is this SMART Health IT R4 simulation address. Its settings select patient standalone mode and the allowed return address. The SDK reads the issuer's SMART discovery document to find the authorization and token endpoints. The patient picker is a convenience for this demo. The patient identifier I trust for clinical reads comes later, in the token response.

“My public client ID is rehabpass-phase1. It identifies this app and anyone can see it. It grants no record access by itself. The redirect URI is rehabpass dot vercel dot app, slash index dot html, over HTTPS. The service and app must agree on that exact callback.

“Here are the permissions. Launch patient asks for patient context. Patient dot r permits the identity read. For the eight search types, r means read and s means search. Observation supplies measurements and labs. MedicationRequest supplies orders. Condition and Procedure supply the history. AllergyIntolerance and Immunization supply reactions and vaccine records. Encounter supplies visits, and CarePlan supplies activities. These are read-only permissions. The evidence shows what the server actually granted in each session. The app needs the selected patient context and requests no offline access or separate identity token.”

[Show `authorize()`, then `completeLaunch()` and the first Patient request in `phase1/smart.mjs`.]

“Here, FHIR dot oauth2 dot authorize starts the redirect. Each launch has fresh state and requires PKCE. The challenge goes to the authorization service, and the verifier stays in the browser. After approval, the service redirects back with a short-lived code and state.

“On return, I check the saved state, issuer, callback and presence of the verifier. FHIR dot oauth2 dot ready exchanges the code with the verifier. The SDK then uses the access token for this Patient read. I check that the returned resource type and ID match the authorized patient. Only then do the section searches begin.”

### 3:30–4:30 · Follow a reading from FHIR to the screen

[Show `phase1/search.mjs`, the Observation mapping in `src/records.ts`, then Adolfo's overview and Vital signs table.]

“Every search includes the authorized patient ID. I also check each returned resource's patient or subject reference. I follow pages from the same FHIR service, remove duplicates and mark incomplete results. A partial section stays out of the passport.

“For blood pressure, I take the systolic and diastolic components from the same panel and keep their units. Adolfo's overview shows 123 over 84.2 millimetres of mercury on June 9, 2020. The earlier panel shows 126 over 76.5 on June 4, 2019. I can open the source detail or read the chart as a table. The dates matter. These measurements describe those visits.”

### 4:30–5:30 · Show what the record leaves open

[Open an order with a recorded status. Mark Unsure. Open My rehab, choose Answered for the walking goal and enter “I want to walk to the bus stop.”]

“Here is a prescription and its recorded status. I'll mark my own answer Unsure. The original order is still visible. My dated answer tells the therapist what needs checking, and it doesn't change the order.

“In My rehab, no matching mobility assessment came back for Adolfo. I still need to ask how he walks. A missing result cannot establish walking independence. The same principle applies to allergies. An empty allergy search only tells me that no records came back.

“For this synthetic demonstration I'll enter a goal once: ‘I want to walk to the bus stop.’ RehabPass identifies that as a patient-reported answer. The therapist can see where it came from.”

### 5:30–6:55 · Share only the approved entries

[Choose one vital, the reviewed order and the goal. Check and remove another order. Preview. Cover the QR, link and code before creation. Pause capture for copying the link or entering the passcode.]

“This is the Kill the Clipboard feature. I can reuse a measurement and an order already in the chart. I'll include my goal and medication review and leave this second prescription out. Here is the preview and the count of reused clinical fields and patient-reported answers. I can inspect the exact FHIR document that will leave the browser.

“I'll choose a 15-minute lifetime and create the share. The browser encrypts the selected snapshot. A private Vercel store keeps the encrypted file and the information needed to check access. The link carries the decryption key in its fragment. I give the recipient the passcode separately.

“I've opened the link in a clean recipient window. This browser has no patient SMART session. After the passcode, it shows the same reading, order and patient answers. The omitted prescription is absent from the delivered document. This can spare the patient some re-entry. The clinic still decides what to record in its own system.”

### 6:55–7:40 · Revoke, sign out and state the limits

[Revoke the share and reopen it in the recipient window. Show the rejection. Sign out of the patient session.]

“I'll revoke the link and try again. Access is now closed. Revocation stops future retrieval. Someone who already saved a copy can keep it.

“All clinical data in this demonstration came from synthetic course records. The app reads them using the patient's authorization. Patient answers stay distinct, and the public evidence leaves out working links, passcodes and tokens. The QR test used a virtual camera. A physical phone scan and third-party viewer compatibility remain open. RehabPass doesn't assess fitness for therapy or write back to the EHR.

“I can now sign out and clear this session. The patient has brought a dated record and a goal to the visit, with control over what the therapist can see.”
