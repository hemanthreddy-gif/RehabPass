# RehabPass Phase 3 · encrypted passport sharing

**The integrated recipient flow passed for Adolfo Marquardt and Alden Considine.** Each run used a new patient standalone SMART session and a separate, signed-out recipient browser on a different HTTPS origin. Both the visible recipient summary and the complete decrypted FHIR document matched the approved preview. [Sanitized live test evidence](phase3/evidence.json)

## What the patients shared

Each test selected one authorized vital-sign Observation and one prescription, then explicitly deselected a second prescription. The test added a dated **Unsure** medication review and a scripted walking goal as patient-reported answers. The sandbox supplied every clinical record. The test wrote nothing to the EHR.

Each resulting R4 document Bundle held eight resources: Composition, minimum Patient identity, the selected Observation and MedicationRequest, and two Questionnaire/QuestionnaireResponse pairs. The responses identify the patient as their source. The medication review refers to the selected order inside the document. The deselected prescription's ID was absent from the complete delivery, and every document reference resolved locally. The preview exposes the exact FHIR JSON as well as its readable summary. [Document projection](src/share-document.ts) · [Shared preview and recipient rendering](src/document-view.tsx)

## Verification

| Check | Result for both patients |
|---|---|
| QR and copy | An independent decoder recovered the link from the displayed QR pixels. Chrome also decoded it from a virtual camera video frame built from those pixels. The decoded URL opened the recipient view. Copy produced the same URL. |
| Recipient independence | The mobile-width recipient had no SMART token, cookies or storage. Its network requests stayed on the recipient origin. |
| Selection fidelity | Compared the full visible summary, full document JSON and independently decrypted compact JWE plaintext against the approved preview. All matched. |
| Passcode | An incorrect code returned 401 with four attempts remaining. The correct separately supplied code opened the selected document. Five lifetime failures disable a share; the storage test verified the counter across a restart. |
| Tampering | Modifying ciphertext or changing the link's expiry hint caused the viewer to reject the document without displaying plaintext. |
| Expiry | With a controlled server clock advanced past 15 minutes, both the manifest and a previously issued, unused file location returned 404. File locations are single-use and valid for at most 60 seconds. |
| Revocation | Owner revocation immediately blocked the manifest and an outstanding file location. The revoked link could not reopen. A second share had a different link and encryption key and opened independently. |
| Edits and sign-out | Editing the draft invalidated its preview. The issued snapshot still contained exactly the previously approved document. Revoke-all on sign-out blocked the remaining active link and cleared browser session state. |
| Persistence | A temporary on-disk SQLite database preserved encrypted shares, remaining attempts and outstanding tickets across a service restart. Revoked and expired shares remained inaccessible after reopening. |

All 13 automated record-handling and storage tests passed. The browser regression also passed for both patients across all 11 modules in desktop and mobile layouts. [Module regression evidence](phase2/evidence.json)

The QR camera test used a virtual camera. A scan with a physical phone remains open. Third-party viewer interoperability, IPS conformance and public release remain unverified.

## Run and use

1. Use Node 24 and the dependencies from `npm ci`. Run `npm start` and open [RehabPass on this computer](https://127.0.0.1:47231/launch.html). The desktop listener uses a temporary local TLS certificate.
2. Sign in with the course sandbox. Review an order under **Medication review**, add your answer in **My rehab**, then open **Share**. Select entries, inspect **Preview selected entries** and expand **Exact FHIR document** if needed.
3. Choose **15 minutes**, **1 hour** or **24 hours**, then **Encrypt and create link**. Copy the link or scan its QR. Give the recipient the passcode separately. Use **Shares this session** to inspect expiry or revoke. Sign-out offers to revoke all active shares before clearing management access. Recipients can retain copies they already opened.
4. For repeatable checks, stop the running app, run `npm test` and `npm run verify:phase3`, then restart with `npm start`. The browser suite requires Chrome, internet access to the course sandbox, and free loopback ports 47231 and 47232. It deletes its temporary database and QR video when finished. The evidence contains no live share URLs, passcodes, owner credentials or tokens.

## Phone-accessible recipient

The default setup is local to the desktop. A physical handset needs a network-reachable HTTPS recipient origin whose certificate it trusts. For a direct TLS listener, configure `REHABPASS_RECIPIENT_ORIGIN` (scheme, hostname and optional port), `REHABPASS_RECIPIENT_BIND` (interface address), `REHABPASS_RECIPIENT_CERT` (local certificate chain path) and `REHABPASS_RECIPIENT_KEY` (local private key path) before starting the server. Newly created links then use that origin. The second listener exposes the viewer, assets, manifests and encrypted files. Issuance and owner revocation stay on the desktop listener.

## Implementation

The sender encrypts the reviewed document using the JOSE library, direct symmetric encryption and A256GCM. Each share has a new 32-byte key, carried in the viewer URL fragment. The server receives ciphertext and stores it with expiry, a salted passcode verifier, a hashed owner credential and a lifetime attempt count. SQLite transactions serialize access checks and invalidation. The normal desktop service stores encrypted shares under the ignored `.rehabpass-data/` directory and purges expired shares. This remains a local synthetic-data prototype. [Sender and receiver protocol](src/share-client.ts) · [Durable share store](phase3/store.mjs) · [HL7 SMART Health Links](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) · [FHIR R4 documents](https://hl7.org/fhir/R4/documents.html)
