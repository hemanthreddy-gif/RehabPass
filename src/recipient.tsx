import { useState } from "react";
import { createRoot } from "react-dom/client";
import { DocumentView } from "./document-view";
import { openShare } from "./share-client";
import type { Document } from "./share-document";
import "./style.css";
const fragment = location.hash;
history.replaceState(null, "", "/viewer");
window.addEventListener("hashchange", () => location.reload());
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
function Recipient() {
  const [pin, setPin] = useState(""),
    [doc, setDoc] = useState<Document | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <main className="recipient">
      <span className="brand">RehabPass</span>
      <h1>Shared passport</h1>
      <section className="panel preview-panel">
        {!doc ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setMessage("");
              try {
                setDoc(await openShare(fragment, pin));
                setPin("");
              } catch (e) {
                const m = e instanceof Error ? e.message : "";
                setMessage(
                  /^(Incorrect passcode|This share|The encrypted|The passport|Invalid passport|The share service)/.test(
                    m,
                  )
                    ? m
                    : "Unable to open this passport.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Separate passcode
              <input
                autoComplete="off"
                type="password"
                inputMode="numeric"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? "Opening…" : "Open passport"}
            </button>
          </form>
        ) : (
          <>
            <DocumentView doc={doc} />
            <button
              onClick={() => {
                setDoc(null);
                setMessage("");
              }}
            >
              Close passport
            </button>
          </>
        )}
        <p role="status">{message}</p>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Recipient />);
