import { useLayoutEffect, useId, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  FileHeart,
  FolderOpen,
  HeartPulse,
  History,
  LayoutDashboard,
  Pill,
  Search,
  ShieldCheck,
  Stethoscope,
  Syringe,
  Table2,
  X,
} from "lucide-react";
import type { Item, Kind, Module, Sections } from "./records";
import { confirmed, dateText } from "./records";
export const icons = {
  Overview: LayoutDashboard,
  "Vital signs": HeartPulse,
  "Lab results": Activity,
  "Medication review": Pill,
  "Conditions & procedures": Stethoscope,
  Allergies: ShieldCheck,
  Immunizations: Syringe,
  Visits: CalendarDays,
  "My rehab": ClipboardList,
  Timeline: History,
  "Digital passport": FileHeart,
};
export const sources: Partial<Record<Module, Kind[]>> = {
  "Vital signs": ["Observation"],
  "Lab results": ["Observation"],
  "Medication review": ["MedicationRequest"],
  "Conditions & procedures": ["Condition", "Procedure"],
  Allergies: ["AllergyIntolerance"],
  Immunizations: ["Immunization"],
  Visits: ["Encounter"],
  "My rehab": ["CarePlan", "Observation"],
};
export const desc: Record<Module, string> = {
  Overview:
    "Your record at a glance, ready for your next rehabilitation visit.",
  "Vital signs":
    "Explore your dated readings and compare measurements in the same units.",
  "Lab results":
    "Review test results, units and reference ranges supplied by the laboratory.",
  "Medication review":
    "Review the original orders and record how you take each medication.",
  "Conditions & procedures":
    "Review documented diagnoses and procedures, with their recorded status.",
  Allergies: "Review documented substances, reactions and verification status.",
  Immunizations: "Review recorded vaccines, doses and administration status.",
  Visits: "Look back at your visits, care teams and locations.",
  "My rehab":
    "Review care plans and prepare the questions your record leaves open.",
  Timeline:
    "Follow dated events across your record and open their source details.",
  "Digital passport":
    "Choose the information you want in your first-visit preview.",
};
export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark">
        <BookOpen size={21} />
      </span>
      RehabPass
    </span>
  );
}
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice" role="status">
      <CircleAlert size={18} />
      <div>{children}</div>
    </div>
  );
}
export function Coverage({
  sections,
  kinds,
  retry,
}: {
  sections: Sections;
  kinds: Kind[];
  retry: () => void;
}) {
  return (
    <>
      {kinds.map((k) => {
        const s = sections[k];
        if (!s || s.state === "complete") return null;
        return (
          <Notice key={k}>
            <strong>
              {k} · {s.state}
            </strong>
            <br />
            {s.state === "denied"
              ? "Access was denied for this section."
              : s.state === "partial"
                ? "Only part of this section could be verified."
                : "This section could not be retrieved."}{" "}
            {s.excluded > 0 && s.excluded + " entries excluded. "}Its entries
            are unavailable for the passport.{" "}
            <button className="text-link" onClick={retry}>
              Retry record load
            </button>
          </Notice>
        );
      })}
    </>
  );
}
export type Statement = { value: string; date: string };
export type Notes = Record<string, Statement>;
export function RecordDialog({
  item,
  close,
  review,
  update,
}: {
  item: Item;
  close: () => void;
  review?: Statement;
  update: (v: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = dialog.current!,
      opener = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="detail-title" onCancel={close}>
      <div className="dialog-head">
        <span className="eyebrow">Source record</span>
        <button
          className="icon-btn"
          aria-label="Close source detail"
          onClick={close}
        >
          <X />
        </button>
      </div>
      <h2 id="detail-title">{item.title}</h2>
      <span className="tag">{item.kind}</span>
      <dl className="detail-grid">
        {[
          [item.dateLabel, item.date || "Date unknown"],
          ["Recorded status", item.status],
          ...(item.summary
            ? [["Recorded value or instructions", item.summary]]
            : []),
          ...item.fields,
          ["Source ID", item.key],
        ].map(([k, v], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {item.kind === "MedicationRequest" && (
        <div className="inset">
          <label>
            My medication review
            <select
              value={review?.value || "Unreviewed"}
              onChange={(e) => update(e.target.value)}
            >
              {["Unreviewed", "Taking", "Stopped", "Unsure"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {review && <p>Patient-reported · {review.date}</p>}
          <small>
            Saved for this session. The original prescription stays in your
            record.
          </small>
        </div>
      )}
    </dialog>
  );
}
export function Chart({ items }: { items: Item[] }) {
  const id = useId();
  const series = new Map<
    string,
    {
      label: string;
      unit: string;
      values: { t: number; y: number; date: string }[];
    }
  >();
  for (const r of items)
    for (const p of r.points) {
      if (
        !r.date ||
        !/^\d{4}-\d\d-\d\d/.test(r.date) ||
        !Number.isFinite(Date.parse(r.date))
      )
        continue;
      const s = series.get(p.key) || {
        label: p.label,
        unit: p.unit,
        values: [],
      };
      s.values.push({ t: Date.parse(r.date), y: p.numeric, date: r.date });
      series.set(p.key, s);
    }
  const [selected, setSelected] = useState(""),
    [mode, setMode] = useState("Chart");
  const key = series.has(selected) ? selected : [...series.keys()][0];
  const s = series.get(key);
  if (!s)
    return (
      <p className="empty">
        No dated, confirmed numeric readings in this selection. All recorded
        values appear in the list below.
      </p>
    );
  const values = [...s.values].sort((a, b) => a.t - b.t);
  const ys = values.map((d) => d.y),
    low = Math.min(...ys),
    high = Math.max(...ys);
  const first = values[0],
    last = values[values.length - 1];
  const x = (t: number) =>
    first.t === last.t ? 260 : 44 + ((t - first.t) / (last.t - first.t)) * 428;
  const y = (v: number) =>
    low === high ? 74 : 116 - ((v - low) / (high - low)) * 85;
  return (
    <section className="panel chart">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">Measurement history</span>
          <h2>Reading trend</h2>
        </div>
        <div className="seg">
          {["Chart", "Table"].map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "Chart" ? (
                <ChartNoAxesCombined size={15} />
              ) : (
                <Table2 size={15} />
              )}{" "}
              {m}
            </button>
          ))}
        </div>
      </div>
      <label>
        Measure and units
        <select value={key} onChange={(e) => setSelected(e.target.value)}>
          {[...series.entries()].map(([k, s]) => (
            <option key={k} value={k}>
              {s.label} ({s.unit})
            </option>
          ))}
        </select>
      </label>
      {mode === "Chart" ? (
        <>
          <svg viewBox="0 0 510 143" role="img" aria-labelledby={id}>
            <title id={id}>
              {s.label}, {values.length} readings in {s.unit}. Use Table for
              exact values.
            </title>
            {[31, 74, 116].map((v, i) => (
              <g key={v}>
                <line
                  x1="42"
                  x2="478"
                  y1={v}
                  y2={v}
                  stroke="#dce3de"
                  strokeDasharray="4 4"
                />
                <text x="1" y={v + 4}>
                  {Number((high - (i * (high - low)) / 2).toPrecision(4))}
                </text>
              </g>
            ))}
            <polyline
              fill="none"
              stroke="#187767"
              strokeWidth="2.5"
              points={values.map((p) => x(p.t) + "," + y(p.y)).join(" ")}
            />
            {values.map((p, i) => (
              <circle key={i} cx={x(p.t)} cy={y(p.y)} r="3" fill="#14695a">
                <title>
                  {p.date} · {p.y} {s.unit}
                </title>
              </circle>
            ))}
          </svg>
          <div className="between muted">
            <span>{dateText(first.date)}</span>
            <span>{dateText(last.date)}</span>
          </div>
        </>
      ) : (
        <div className="scroll-table">
          <table>
            <caption>{s.label} measurements</caption>
            <thead>
              <tr>
                <th>Source date</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {values.map((p, i) => (
                <tr key={i}>
                  <td>{p.date}</td>
                  <td>
                    {p.y} {s.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <small>
        {values.length} confirmed {values.length === 1 ? "reading" : "readings"}{" "}
        · {s.unit}
      </small>
    </section>
  );
}
export function RecordList({
  items,
  module,
  open,
  notes,
  complete = true,
}: {
  items: Item[];
  module: Module;
  open: (r: Item) => void;
  notes: Notes;
  complete?: boolean;
}) {
  const [query, setQuery] = useState(""),
    [group, setGroup] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [page, setPage] = useState(0);
  const [resultState, setResultState] = useState("all");
  const timeline = module === "Timeline";
  const withChart = module === "Vital signs";
  const category = (r: Item) => (timeline ? r.kind : r.group || r.title);
  const choices = [...new Set(items.map(category))].sort();
  const filtered = items.filter(
    (r) =>
      (resultState === "all" ||
        (resultState === "confirmed") === confirmed(r.status)) &&
      (!group || group === category(r)) &&
      (!from || (!!r.date && r.date.slice(0, 10) >= from)) &&
      (!to || (!!r.date && r.date.slice(0, 10) <= to)) &&
      [r.title, r.summary, r.status, r.group, ...r.fields.flat()]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 12) - 1),
  );
  const visible = filtered.slice(current * 12, current * 12 + 12);
  const rangeControls = timeline || withChart || module === "Lab results";
  const showGroup = timeline || withChart || items.some((r) => r.group);
  return (
    <>
      <div className="filters">
        <label className="search-box">
          <Search size={16} />
          <input
            aria-label="Search records"
            placeholder="Search records"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </label>
        {showGroup && (
          <label>
            {timeline
              ? "Event type"
              : withChart
                ? "Measurement"
                : "Record group"}
            <select
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setPage(0);
              }}
            >
              <option value="">
                All {timeline ? "types" : withChart ? "measurements" : "groups"}
              </option>
              {choices.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        {(withChart || module === "Lab results") && (
          <label>
            Result status
            <select
              value={resultState}
              onChange={(e) => {
                setResultState(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">All results</option>
              <option value="confirmed">Final, amended or corrected</option>
              <option value="other">Other recorded statuses</option>
            </select>
          </label>
        )}
        {rangeControls && (
          <>
            <label>
              From
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(0);
                }}
              />
            </label>
          </>
        )}
      </div>
      {withChart && <Chart items={filtered} />}
      <section className="panel list-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">From your health record</span>
            <h2>{timeline ? "Event history" : "Record entries"}</h2>
          </div>
          <span className="tag">
            {filtered.length} {filtered.length === 1 ? "entry" : "entries"}
          </span>
        </div>
        {filtered.length === 0 ? (
          <p className="empty">
            {items.length
              ? "No entries match these filters."
              : !complete
                ? "No verified entries to display."
                : module === "Allergies"
                  ? "No allergy records returned."
                  : "No matching records returned."}
          </p>
        ) : (
          <>
            {(timeline
              ? ([
                  ["Dated events", visible.filter((r) => r.date)],
                  ["Undated events", visible.filter((r) => !r.date)],
                ] as const)
              : ([["", visible]] as const)
            ).map(
              ([name, list]) =>
                list.length > 0 && (
                  <div key={name}>
                    {name && <h3>{name}</h3>}
                    <div className="scroll-table">
                      <table>
                        <caption className="sr">
                          {module} source entries
                        </caption>
                        <thead>
                          <tr>
                            <th>Record</th>
                            <th>Source date</th>
                            <th>Recorded status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r) => (
                            <tr key={r.key}>
                              <td>
                                <button
                                  className="record-link"
                                  onClick={() => open(r)}
                                >
                                  {r.title}
                                  <ChevronRight size={14} />
                                </button>
                                <small>{r.summary || r.group || r.kind}</small>
                                {notes[r.key] && (
                                  <small>
                                    Patient-reported: {notes[r.key].value}
                                  </small>
                                )}
                              </td>
                              <td>
                                {dateText(r.date)}
                                <small>{r.dateLabel}</small>
                              </td>
                              <td>{r.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ),
            )}
            <div className="pager">
              <span>
                {current * 12 + 1}–
                {Math.min(filtered.length, current * 12 + 12)} of{" "}
                {filtered.length}
              </span>
              <button
                aria-label="Previous page"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                aria-label="Next page"
                disabled={(current + 1) * 12 >= filtered.length}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
