import { useEffect, useRef, useState } from "react";
import { issueShare, revokeShare, type ManagedShare } from "./share-client";
import type { Document } from "./share-document";
export function CreateShare({
  doc,
  onIssue,
}: {
  doc: Document;
  onIssue: (s: ManagedShare) => void;
}) {
  const [ttl, setTtl] = useState(900),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, [doc]);
  return (
    <div className="share-action">
      <label>
        Expires after
        <select
          value={ttl}
          disabled={busy}
          onChange={(e) => setTtl(Number(e.target.value))}
        >
          <option value={900}>15 minutes</option>
          <option value={3600}>1 hour</option>
          <option value={86400}>24 hours</option>
        </select>
      </label>
      <p>
        Anyone with the link and separate passcode can open this snapshot and
        keep a copy. Later edits do not update it.
      </p>
      <button
        className="primary"
        disabled={busy}
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            const share = await issueShare(doc, ttl);
            if (live.current) onIssue(share);
            else await revokeShare(share);
          } catch {
            if (live.current)
              setError(
                "Sharing failed. Check your connection or select fewer entries, then try again.",
              );
          } finally {
            if (live.current) setBusy(false);
          }
        }}
      >
        {busy ? "Encrypting…" : "Encrypt and create link"}
      </button>
      <p role="status">{error}</p>
    </div>
  );
}
export function ShareHistory({
  shares,
  onRevoke,
}: {
  shares: ManagedShare[];
  onRevoke: (s: ManagedShare) => Promise<void>;
}) {
  const [now, setNow] = useState(Date.now),
    [message, setMessage] = useState("");
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="panel share-history">
      <h2>Shares this session</h2>
      {shares.map((s, i) => {
        const status = s.revoked
          ? "Revoked"
          : s.exp * 1000 <= now
            ? "Expired"
            : "Active";
        return (
          <article key={s.id} data-share-status={status}>
            <h3>
              Passport {shares.length - i} · {status}
            </h3>
            <small>
              Created {new Date(s.created).toLocaleString()} · Expires{" "}
              {new Date(s.exp * 1000).toLocaleString()}
            </small>
            <p>{s.categories.join(" · ")}</p>
            {status === "Active" && (
              <>
                <img
                  src={s.qr}
                  alt="Scan to open this passport"
                  width={250}
                  height={250}
                />
                <p>
                  <a href={s.link} target="_blank" rel="noreferrer">
                    Open recipient link
                  </a>
                </p>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(s.link);
                      setMessage("Link copied.");
                    } catch {
                      setMessage("Copy the recipient link using your browser.");
                    }
                  }}
                >
                  Copy link
                </button>
                <p>
                  Send this passcode separately:{" "}
                  <output aria-label="Share passcode">{s.pin}</output>
                </p>
                <button
                  onClick={() =>
                    onRevoke(s)
                      .then(() => setMessage("Share revoked."))
                      .catch(() =>
                        setMessage("Could not confirm revocation. Try again."),
                      )
                  }
                >
                  Revoke share
                </button>
              </>
            )}
          </article>
        );
      })}
      <p role="status">{message}</p>
    </section>
  );
}
