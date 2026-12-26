# Phase 4 release verification

[Open the patient app](https://rehabpass.vercel.app/launch.html) · [Reviewer README](README.md) · [Spoken OBS script](phase4/recording.md) · [Versioned release and final verification results](https://github.com/hemanthreddy-gif/RehabPass/releases/tag/phase-4)

## Release evidence

The public deployment uses Vercel Hobby, one Node 24 function and private Vercel Blob storage. The SMART callback is `https://rehabpass.vercel.app/index.html`. The independent reader starts at `/viewer` with the private share fragment supplied by the patient. Local desktop tests still use SQLite on the loopback service. Each deployed request loads and conditionally updates a private file containing the same encrypted-share state. The deployment uses the existing first-party storage integration and stays within Hobby quotas. [Storage pricing and free limits](https://vercel.com/docs/vercel-blob/usage-and-pricing)

The tagged release records the tested commit, deployment, timestamps and results. Its attached JSON files are written only after all assertions in each respective public browser suite pass. They record the served file fingerprints and contain no usable sharing links, tokens, passcodes or owner credentials. The older phase reports describe their own local tests. [Deployed record checks](https://github.com/hemanthreddy-gif/RehabPass/releases/download/phase-4/deployed-records.json) · [Deployed sharing checks](https://github.com/hemanthreddy-gif/RehabPass/releases/download/phase-4/deployed-sharing.json)

| Credential criterion | Release checks and expected observations |
|---|---|
| 1. Working app and purpose | Start signed out. Choose Adolfo and Alden in separate sessions. Open all 11 views at 1440 × 900 and 390 × 844. Check layout, keyboard return and automated accessibility. The README compares the actual course starter. |
| 2. FHIR retrieval and use | Verify nine resource types per patient. The Patient read succeeds after the authorized exchange. The eight filtered searches complete. Denied sections remain ineligible for sharing. A live retry recovers the real record. |
| 3. SMART workflow | S256 challenge, code verifier, token response and matching authenticated Patient read. The signed-out entry clears an abandoned launch. Denied consent produces no exchange. A controlled HTTP 401 during retrieval clears the patient view and session. |
| 4. Accuracy | The readings retain units and dates. Both patients have a prior comparable BP and an explicit mobility gap. Mapping tests cover incompatible units, nonfinal values, explicit allergy negatives, empty, partial, denied and unavailable results. The source order stays intact beside the dated patient answer. |
| 5. Responsible development | The production build type-checks. Fourteen unit and storage tests cover clinical mapping, reference and paging checks, persistent state and concurrent file-ticket/passcode updates. Browser tests exercise offline creation, recovery, revocation and clearing storage at sign-out. |
| 6. Kill the Clipboard | Compare both the clean recipient's visible summary and the decrypted bytes with the preview. Check the omitted prescription, incorrect passcode, copy, virtual-camera scan, tamper rejection, single-use download, immutable snapshot and independent new share. Enforce revocation and 15-minute expiry at both manifest and file access. |

The public expiry test waits for wall-clock expiry for both real shares. It reserves a still-valid, unused download shortly before expiry and then tries both the manifest and that download after expiry. The local test advances a controlled clock. A fresh recipient browser on the public site is independent of the patient's SMART session. The earlier local suite also tested a separate recipient origin.

## Release fixes

An initial deployment created share reservations but rejected publication and revocation when using the download response's ETag. The fix obtains the storage revision from the metadata API before reading the fresh private content. Every update or deletion still requires that revision. A conflicting write retries with current state. A concurrency regression test checks that two function instances can consume a download ticket only once and share a single five-attempt budget. [Storage implementation](phase4/private-store.mjs) · [Regression test](phase4/private-store.test.mjs)

## Open acceptance items

- The physical phone scan remains open by request. The automated camera path uses the pixels of the actual generated QR.
- The learner will record the OBS demonstration with their own narration. The final YouTube URL, timestamps, duration, signed-out playback check and video review for sensitive material remain open. The course submission, confirmation and credential decision also remain open.
- Automated browser access and accessibility checks are documented. An independent human review and a full manual assistive-technology review remain open.
- Clinic EHR import, third-party SMART Health Link viewers and IPS validation were outside this release's verification. The app makes no claim of clinical clearance. Clinical numbers reflect the synthetic course records as tested.
