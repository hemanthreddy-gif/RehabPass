import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type * as F from "fhir/r4";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileHeart,
  FolderOpen,
  HeartPulse,
  History,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { authorize, completeLaunch, search } from "./smart/authorize.mjs";
import { kinds } from "./smart/config.mjs";
import { PatientPicker } from "./patient-picker";
import {
  age,
  confirmed,
  dateText,
  elapsedDays,
  previousReading,
  mapRecord,
  missing,
  modules,
  ordered,
} from "./records";
import type { Item, Kind, Module, Sections, Section } from "./records";
import {
  Brand,
  Coverage,
  desc,
  icons,
  Notice,
  RecordDialog,
  RecordList,
  sources,
  type Notes,
} from "./components";
import { Intake, Passport, type Answers } from "./passport";
import { revokeShare, type ManagedShare } from "./share-client";
import "./style.css";

const clinicalKinds = kinds as Kind[];
const recordModules = modules.filter(
  (m) => !["Overview", "My rehab", "Digital passport"].includes(m),
);
const nav = [
  { name: "Overview", icon: LayoutDashboard, module: "Overview" },
  { name: "Records", icon: FolderOpen, module: "Vital signs" },
  { name: "My rehab", icon: ClipboardList, module: "My rehab" },
  { name: "Share", icon: FileHeart, module: "Digital passport" },
] as const;
const patientName = (p: F.Patient) => {
  const n = p.name?.find((x) => x.use === "official") || p.name?.[0];
  return (
    n?.text ||
    [...(n?.given || []), n?.family].filter(Boolean).join(" ") ||
    "Name unavailable"
  );
};
function endSession() {
  sessionStorage.clear();
  location.replace("/launch.html");
}
function Cover() {
  return (
    <div className="cover-art" aria-hidden="true">
      <div className="cover-book">
        <div className="book-top">
          <BookOpen /> RehabPass
        </div>
        <div className="book-emblem">
          <HeartPulse size={62} strokeWidth={1.1} />
        </div>
        <div className="book-bottom">
          Personal health
          <br />
          passport
        </div>
      </div>
    </div>
  );
}
function Gate({ message, busy }: { message: string; busy: boolean }) {
  const [starting, setStarting] = useState(false),
    [choosing, setChoosing] = useState(false),
    [error, setError] = useState("");
  const cancelPicker = useCallback(() => setChoosing(false), []);
  const signIn = useCallback(async (id: string) => {
    setChoosing(false);
    setStarting(true);
    try {
      await authorize(id);
    } catch {
      setError("Sign-in could not start. Check your connection and try again.");
      setStarting(false);
    }
  }, []);
  return (
    <div className="gate">
      <header>
        <Brand />
        <span className="tag">
          <ShieldCheck size={15} /> Synthetic sandbox
        </span>
      </header>
      <main className="gate-body">
        <div>
          <span className="eyebrow">Personal health & rehabilitation</span>
          <h1>
            Your health
            <br />
            <em>passport.</em>
          </h1>
          <p>
            Bring your health record, rehabilitation goals and questions
            together for your first visit.
          </p>
          {message && <Notice>{message}</Notice>}
          {error && <Notice>{error}</Notice>}
          {busy ? (
            <>
              <p role="status">Opening your authorized record…</p>
              <button onClick={endSession}>Cancel and sign out</button>
            </>
          ) : (
            <button
              className="primary"
              disabled={starting}
              onClick={() => {
                setError("");
                setChoosing(true);
              }}
            >
              {starting ? "Connecting…" : "Sign in to your passport"}
              <ArrowRight size={18} />
            </button>
          )}
          <small>
            <LockKeyhole size={14} /> Patient standalone sign-in through SMART
            Health IT
          </small>
          {choosing && <PatientPicker onCancel={cancelPicker} onSelect={signIn} />}
        </div>
        <Cover />
      </main>
    </div>
  );
}
function Overview({
  patient,
  items,
  sections,
  go,
  open,
}: {
  patient: F.Patient;
  items: Item[];
  sections: Sections;
  go: (m: Module) => void;
  open: (i: Item) => void;
}) {
  const name = patientName(patient),
    years = age(patient.birthDate);
  const vitals = items.filter(
    (r) => r.module === "Vital signs" && confirmed(r.status) && r.date,
  );
  const latest = new Map<string, Item>();
  for (const r of vitals) if (!latest.has(r.title)) latest.set(r.title, r);
  const highlights = [...latest.values()]
    .sort((a, b) => {
      const priority = [
        "Blood pressure",
        "Heart rate",
        "Weight",
        "Height",
        "Body mass index",
        "Respiratory rate",
        "Oxygen saturation",
        "Body temperature",
      ];
      return (
        (priority.includes(a.title) ? priority.indexOf(a.title) : 99) -
        (priority.includes(b.title) ? priority.indexOf(b.title) : 99)
      );
    })
    .slice(0, 3);
  const last = [
    patient.meta?.lastUpdated,
    ...items.map((r) => r.fields.find(([k]) => k === "Source update")?.[1]),
  ]
    .filter((x): x is string => !!x)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return (
    <>
      <section className="identity">
        <div>
          <div className="eyebrow">
            <BookOpen size={15} /> Patient passport
          </div>
          <h2>{name}</h2>
          <div className="identity-facts">
            <span>
              Born <b>{dateText(patient.birthDate)}</b>
            </span>
            <span>
              Age <b>{years ?? "Unknown"}</b>
            </span>
            <span>
              Recorded gender <b>{patient.gender || "Unknown"}</b>
            </span>
          </div>
          <details>
            <summary>Patient identifiers</summary>
            <p>FHIR patient ID · {patient.id}</p>
            {patient.identifier?.map((v, i) => (
              <p key={i}>
                {v.type?.text || v.system || "Identifier"} ·{" "}
                {v.value || missing}
              </p>
            ))}
          </details>
        </div>
        <div className="identity-art" aria-hidden="true">
          <BookOpen size={82} strokeWidth={0.8} />
        </div>
      </section>
      <div className="section-title">
        <div>
          <span className="eyebrow">From your record</span>
          <h2>Latest vital signs</h2>
          <small>
            Open a reading to see the full recorded value. Overview values are
            rounded.
          </small>
        </div>
        <button className="text-link" onClick={() => go("Vital signs")}>
          View all <ArrowRight size={15} />
        </button>
      </div>
      <div className="metrics">
        {highlights.map((r) => {
          const previous = previousReading(r, vitals);
          return (
            <button className="metric" key={r.key} onClick={() => open(r)}>
              <span className="between">
                <span>{r.title}</span>
                <HeartPulse size={17} />
              </span>
              <strong>{r.overviewValue || r.summary}</strong>
              <small>
                {dateText(r.date)} · {elapsedDays(r.date)}
              </small>
              {previous && (
                <small>
                  Previous · {previous.overviewValue || previous.summary} ·{" "}
                  {dateText(previous.date)}
                </small>
              )}
            </button>
          );
        })}
        {!highlights.length && (
          <p>No confirmed, dated vital signs available.</p>
        )}
      </div>
      <div className="overview-columns">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Record history</span>
              <h2>Recent events</h2>
            </div>
            <History />
          </div>
          {items
            .filter((r) => r.date)
            .slice(0, 4)
            .map((r) => (
              <button key={r.key} className="event" onClick={() => open(r)}>
                <span className="event-icon">
                  <CalendarDays size={17} />
                </span>
                <span>
                  <b>{r.title}</b>
                  <small>
                    {r.dateLabel} · {dateText(r.date)}
                  </small>
                </span>
                <ArrowRight size={15} />
              </button>
            ))}
          <button className="text-link" onClick={() => go("Timeline")}>
            Open timeline <ArrowRight size={15} />
          </button>
        </section>
        <section className="panel coverage">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">SMART Health IT</span>
              <h2>Record coverage</h2>
            </div>
            <FolderOpen />
          </div>
          {clinicalKinds.map((k) => (
            <div className="coverage-row" key={k}>
              <span>{k}</span>
              <b>
                {sections[k]?.count ?? "…"}{" "}
                <small>{sections[k]?.state || "Loading"}</small>
              </b>
            </div>
          ))}
          <small>Latest source update · {dateText(last)}</small>
        </section>
      </div>
    </>
  );
}
function Dashboard({
  patient,
  sections,
  retry,
  loading,
}: {
  patient: F.Patient;
  sections: Sections;
  retry: () => void;
  loading: boolean;
}) {
  const [module, go] = useState<Module>("Overview"),
    [detail, setDetail] = useState<Item | null>(null),
    [notes, setNotes] = useState<Notes>({}),
    [answers, setAnswers] = useState<Answers>({}),
    [selection, setSelection] = useState<Set<string>>(new Set());
  const [shares, setShares] = useState<ManagedShare[]>([]),
    [leaving, setLeaving] = useState(false),
    [revokeError, setRevokeError] = useState("");
  async function revoke(s: ManagedShare) {
    await revokeShare(s);
    setShares((prev) =>
      prev.map((x) =>
        x.id === s.id
          ? { ...x, revoked: true, qr: "", pin: "", owner: "", link: "" }
          : x,
      ),
    );
  }
  const activeShares = shares.filter(
    (s) => !s.revoked && s.exp * 1000 > Date.now(),
  );
  const items = useMemo(
    () =>
      ordered(
        clinicalKinds.flatMap((k) =>
          Array.from(sections[k]?.resources.values() || []).map(mapRecord),
        ),
      ),
    [sections],
  );
  const activeNav = recordModules.includes(module)
    ? "Records"
    : module === "Digital passport"
      ? "Share"
      : module;
  const filtered = items.filter((r) => r.module === module);
  const knownSources = sources[module] || clinicalKinds;
  const change = (next: Module) => {
    go(next);
    setDetail(null);
    window.scrollTo(0, 0);
  };
  const relevant = module === "Timeline" ? items : filtered;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [module]);
  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside>
        <Brand />
        <nav aria-label="Main navigation">
          {nav.map((n) => (
            <button
              aria-current={activeNav === n.name ? "page" : undefined}
              className={activeNav === n.name ? "active" : ""}
              key={n.name}
              onClick={() => change(n.module)}
            >
              <n.icon size={19} />
              {n.name}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <ShieldCheck size={18} />
          <span>
            Connected sandbox<small>SMART Health IT · R4</small>
          </span>
        </div>
      </aside>
      <div className="workspace">
        <header className="top">
          <span>
            <BookOpen size={16} /> Patient workspace <i>/</i> <b>{activeNav}</b>
          </span>
          <button
            onClick={() =>
              activeShares.length ? setLeaving(true) : endSession()
            }
            aria-label="Sign out"
          >
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </header>
        <main id="main">
          {leaving && (
            <section
              className="notice"
              aria-label="Share management before sign-out"
            >
              <div>
                <h2>Active shares</h2>
                <p>
                  Signing out clears your management access. Active links
                  continue until expiry unless revoked.
                </p>
                <button
                  onClick={async () => {
                    try {
                      await Promise.all(activeShares.map(revoke));
                      endSession();
                    } catch {
                      setRevokeError(
                        "Could not revoke every share. Retry or stay signed in.",
                      );
                    }
                  }}
                >
                  Revoke all and sign out
                </button>{" "}
                <button onClick={endSession}>Keep links and sign out</button>{" "}
                <button onClick={() => setLeaving(false)}>
                  Stay signed in
                </button>
                <p role="status">{revokeError}</p>
              </div>
            </section>
          )}
          <div className="page-head">
            <span className="eyebrow">
              <span className="dot" /> Personal health passport
            </span>
            <h1 ref={heading} tabIndex={-1}>
              {module === "Overview" ? "Your overview" : module}
            </h1>
            <p>{desc[module]}</p>
          </div>
          {activeNav === "Records" && (
            <nav className="record-nav" aria-label="Record sections">
              {recordModules.map((m) => {
                const Icon = icons[m];
                return (
                  <button
                    key={m}
                    aria-current={module === m ? "page" : undefined}
                    onClick={() => change(m)}
                  >
                    <Icon size={15} />
                    {m}
                  </button>
                );
              })}
            </nav>
          )}
          {loading ? (
            <section className="panel" role="status">
              Loading authorized record sections…
            </section>
          ) : (
            <>
              <Coverage
                sections={sections}
                kinds={knownSources}
                retry={() => {
                  setSelection(new Set());
                  setDetail(null);
                  retry();
                }}
              />
              {module === "Overview" ? (
                <Overview
                  patient={patient}
                  items={items}
                  sections={sections}
                  go={change}
                  open={setDetail}
                />
              ) : module === "Digital passport" ? (
                <Passport
                  shares={shares}
                  onIssue={(s) => setShares((prev) => [s, ...prev])}
                  onRevoke={revoke}
                  items={items}
                  sections={sections}
                  id={patient.id!}
                  name={patientName(patient)}
                  selection={selection}
                  setSelection={setSelection}
                  notes={notes}
                  answers={answers}
                />
              ) : (
                <>
                  {module === "My rehab" && (
                    <>
                      <div className="inset rehab-note">
                        <h2>Rehabilitation questions</h2>
                        <p>
                          {sections.Observation?.state !== "complete"
                            ? "Assessment records are incomplete. Walking assistance still needs confirmation."
                            : filtered.some(
                                  (r) => r.group === "Mobility assessments",
                                )
                              ? "Mobility-related records are available below. Confirm current walking assistance at your visit."
                              : "No matching mobility assessment was identified. How do you currently walk?"}
                        </p>
                        <p>
                          {sections.CarePlan?.count
                            ? "Review plan activities below. A planned period alone cannot confirm an appointment."
                            : "Follow-up remains unconfirmed."}
                        </p>
                      </div>
                      <Intake
                        answers={answers}
                        change={(q, a) =>
                          setAnswers((prev) => {
                            const next = { ...prev, [q]: a };
                            if (
                              q === "Pain" &&
                              (a.mode !== "Answered" || !a.text.trim())
                            )
                              delete next["Pain location"];
                            return next;
                          })
                        }
                      />
                    </>
                  )}
                  <RecordList
                    key={module}
                    items={relevant}
                    module={module}
                    open={setDetail}
                    notes={notes}
                    complete={knownSources.every(
                      (k) => sections[k]?.state === "complete",
                    )}
                  />
                </>
              )}
            </>
          )}
        </main>
        <footer>
          <span>RehabPass</span> Synthetic patient records · Read-only access
        </footer>
      </div>
      {detail && (
        <RecordDialog
          item={detail}
          close={() => setDetail(null)}
          review={notes[detail.key]}
          update={(v) =>
            setNotes((old) => {
              const next = { ...old };
              if (v === "Unreviewed") delete next[detail.key];
              else
                next[detail.key] = { value: v, date: new Date().toISOString() };
              return next;
            })
          }
        />
      )}
    </div>
  );
}
function App() {
  const [patient, setPatient] = useState<F.Patient | null>(null),
    [sections, setSections] = useState<Sections>({}),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(
      location.pathname === "/index.html" && !!location.search,
    ),
    [message, setMessage] = useState("");
  const launch = useRef<Awaited<ReturnType<typeof completeLaunch>> | null>(
      null,
    ),
    controller = useRef<AbortController | null>(null);
  const clear = useCallback((reason: string) => {
    controller.current?.abort();
    launch.current = null;
    sessionStorage.clear();
    setPatient(null);
    setSections({});
    setLoading(false);
    setBusy(false);
    setMessage(reason);
    history.replaceState(null, "", "/launch.html");
  }, []);
  const load = useCallback(async () => {
    const auth = launch.current;
    if (!auth) return;
    controller.current?.abort();
    const run = new AbortController();
    controller.current = run;
    setLoading(true);
    const next: Sections = {};
    try {
      await Promise.all(
        clinicalKinds.map(async (k) => {
          const s = (await search(
            auth.client,
            k,
            auth.id,
            run.signal,
          )) as Section;
          if (s.state === "expired") {
            if (!run.signal.aborted)
              clear("Your session expired. Sign in again.");
            return;
          }
          next[k] = s;
        }),
      );
      if (!run.signal.aborted) {
        setSections(next);
        setLoading(false);
      }
    } catch {
      if (!run.signal.aborted)
        clear("The record load was interrupted. Sign in again.");
    }
  }, [clear]);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) endSession();
    };
    window.addEventListener("pageshow", restore);
    if (location.pathname === "/index.html" && location.search) {
      completeLaunch()
        .then(async (auth) => {
          if (!active) return;
          const expiry = auth.client.state.expiresAt;
          if (expiry) {
            const ms = expiry * 1000 - Date.now();
            if (ms <= 0) {
              clear("Your session expired. Sign in again.");
              return;
            }
            timer = setTimeout(
              () => clear("Your session expired. Sign in again."),
              ms,
            );
          }
          launch.current = auth;
          setPatient(auth.patient);
          setBusy(false);
          await load();
        })
        .catch(() => {
          if (active)
            clear(
              "Authorization could not be completed. Start a fresh sign-in.",
            );
        });
    } else {
      sessionStorage.clear();
      if (location.pathname === "/index.html")
        history.replaceState(null, "", "/launch.html");
    }
    return () => {
      active = false;
      controller.current?.abort();
      clearTimeout(timer);
      window.removeEventListener("pageshow", restore);
    };
  }, [clear, load]);
  return patient ? (
    <Dashboard
      patient={patient}
      sections={sections}
      retry={load}
      loading={loading}
    />
  ) : (
    <Gate busy={busy} message={message} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
