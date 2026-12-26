import { useState } from "react";
import { ArrowRight, ClipboardList, FileCheck2 } from "lucide-react";
import type { Item, Sections } from "./records";
import { dateText, modules } from "./records";
import { createDocument, canProject, type Document } from "./share-document";
import { DocumentView } from "./document-view";
import { CreateShare, ShareHistory } from "./share-controls";
import type { ManagedShare } from "./share-client";
import type { Notes } from "./components";

export type Answer = { mode: string; text: string; date: string };
export type Answers = Record<string, Answer>;
const questions = [
  "Walking assistance",
  "Walking aids",
  "Daily activities",
  "Pain",
  "Pain location",
  "Falls in the past 30 days",
  "My walking or rehabilitation goal",
  "Arranged follow-up",
  "Questions for my therapist",
];
export function Intake({
  answers,
  change,
}: {
  answers: Answers;
  change: (name: string, answer: Answer) => void;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">Patient-reported · this session</span>
          <h2>First-visit questions</h2>
        </div>
        <ClipboardList />
      </div>
      <p>
        Answer in your own words. Your care team’s source record stays
        unchanged.
      </p>
      {questions
        .filter(
          (q) =>
            q !== "Pain location" ||
            (answers.Pain?.mode === "Answered" && answers.Pain.text.trim()),
        )
        .map((q) => {
          const a = answers[q];
          return (
            <div className="question" key={q}>
              <label>
                {q}
                <select
                  aria-label={q + " response status"}
                  value={a?.mode || "Skipped"}
                  onChange={(e) =>
                    change(q, {
                      mode: e.target.value,
                      text: "",
                      date: new Date().toISOString(),
                    })
                  }
                >
                  {["Skipped", "Answered", "Unknown", "Declined"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {a?.mode === "Answered" && (
                <textarea
                  aria-label={q + " answer"}
                  maxLength={1600}
                  value={a.text}
                  onChange={(e) =>
                    change(q, {
                      ...a,
                      text: e.target.value,
                      date: new Date().toISOString(),
                    })
                  }
                />
              )}
              {a && <small>Patient-reported · {a.date}</small>}
            </div>
          );
        })}
    </section>
  );
}
export function Passport({
  items,
  shares,
  onIssue,
  onRevoke,
  sections,
  id,
  name,
  selection,
  setSelection,
  answers,
  notes,
}: {
  shares: ManagedShare[];
  onIssue: (s: ManagedShare) => void;
  onRevoke: (s: ManagedShare) => Promise<void>;
  items: Item[];
  sections: Sections;
  id: string;
  name: string;
  selection: Set<string>;
  setSelection: (s: Set<string>) => void;
  answers: Answers;
  notes: Notes;
}) {
  const [group, setGroup] = useState("Vital signs"),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(20),
    [preview, setPreview] = useState<Document | null>(null);
  const raw = (r: Item) =>
    sections[r.kind]?.resources.get(r.key.slice(r.kind.length + 1));
  const eligible = (r: Item) =>
    r.eligible &&
    sections[r.kind]?.state === "complete" &&
    !!raw(r) &&
    canProject(raw(r)!);
  const options = items.filter((r) => r.module === group && eligible(r));
  const available = options.filter((r) =>
    r.title.toLowerCase().includes(query.toLowerCase()),
  );
  const myAnswers = Object.entries(answers).filter(
    ([q, a]) =>
      a.mode !== "Skipped" &&
      (a.mode !== "Answered" || a.text.trim()) &&
      (q !== "Pain location" ||
        (answers.Pain?.mode === "Answered" && answers.Pain.text.trim())),
  );
  const change = (keys: string[], on: boolean) => {
    const next = new Set(selection);
    for (const k of keys)
      if (on) next.add(k);
      else next.delete(k);
    setSelection(next);
    setPreview(null);
  };
  const chosenRecords = items.filter(
    (r) => selection.has(r.key) && eligible(r),
  );
  const chosenAnswers = myAnswers.filter(([q]) => selection.has("answer/" + q));
  function assemble() {
    setPreview(
      createDocument(
        id,
        name,
        chosenRecords.map((r) => raw(r)!),
        chosenAnswers,
        notes,
      ),
    );
  }
  const groupKeys =
    group === "My answers"
      ? myAnswers.map(([q]) => "answer/" + q)
      : available.map((r) => r.key);
  return (
    <div className="passport-layout">
      <section className="panel">
        <span className="eyebrow">Passport contents</span>
        <h2>Select entries</h2>
        <p>
          Choose what to include. Optional records start unchecked. Medication
          selections include your dated review when present.
        </p>
        <div className="inset">
          <strong>Required identity</strong>
          <div>
            {name} · Patient ID {id}
          </div>
        </div>
        <label>
          Section
          <select
            aria-label="Passport section"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setLimit(20);
              setQuery("");
            }}
          >
            {[
              ...modules.filter(
                (m) =>
                  !["Overview", "Timeline", "Digital passport"].includes(m),
              ),
              "My answers",
            ].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        {group !== "My answers" && (
          <label>
            Find entries
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(20);
              }}
            />
          </label>
        )}
        <label className="check-row">
          <input
            type="checkbox"
            disabled={!groupKeys.length}
            checked={
              !!groupKeys.length && groupKeys.every((k) => selection.has(k))
            }
            onChange={(e) => change(groupKeys, e.target.checked)}
          />
          Select all matching entries ({groupKeys.length})
        </label>
        {group === "My answers"
          ? myAnswers.map(([q, a]) => (
              <label className="check-row" key={q}>
                <input
                  type="checkbox"
                  checked={selection.has("answer/" + q)}
                  onChange={(e) => change(["answer/" + q], e.target.checked)}
                />
                {q} · {a.text || a.mode}
              </label>
            ))
          : available.slice(0, limit).map((r) => (
              <label className="check-row" key={r.key}>
                <input
                  type="checkbox"
                  checked={selection.has(r.key)}
                  onChange={(e) => change([r.key], e.target.checked)}
                />
                <span>
                  {r.title}
                  <small>
                    {dateText(r.date)} · {r.status}
                  </small>
                </span>
              </label>
            ))}
        {!groupKeys.length && (
          <p className="empty">No eligible entries in this selection.</p>
        )}
        {group !== "My answers" && available.length > limit && (
          <button onClick={() => setLimit(limit + 20)}>
            Show more entries
          </button>
        )}
      </section>
      <section className="panel preview-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Digital passport</span>
            <h2>Your preview</h2>
          </div>
          <FileCheck2 />
        </div>
        <p>
          Review the recipient copy before sharing. It includes the required
          identity and the entries you select.
        </p>
        <button
          className="primary"
          disabled={!chosenRecords.length && !chosenAnswers.length}
          onClick={assemble}
        >
          Preview selected entries <ArrowRight size={16} />
        </button>
        {preview && (
          <>
            <DocumentView doc={preview} />
            <CreateShare
              key={preview.identifier?.value}
              doc={preview}
              onIssue={onIssue}
            />
          </>
        )}
      </section>
      {shares.length > 0 && (
        <ShareHistory shares={shares} onRevoke={onRevoke} />
      )}
    </div>
  );
}
