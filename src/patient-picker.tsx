import { useEffect, useRef, useState } from "react";

const directoryOrigin = "https://patient-browser.smarthealthit.org";

export function PatientPicker({ onSelect, onCancel }: {
  onSelect: (id: string) => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    function receive(event: MessageEvent) {
      const picker = frame.current?.contentWindow;
      if (!picker || event.source !== picker || event.origin !== directoryOrigin) return;
      if (event.data?.type === "ready") {
        picker.postMessage({ type: "config", data: { outputMode: "id-list", submitStrategy: "manual" } }, directoryOrigin);
      } else if (event.data?.type === "close") {
        onCancel();
      } else if (event.data?.type === "result") {
        const id = event.data.data;
        if (typeof id === "string" && /^[A-Za-z0-9.-]{1,64}$/.test(id)) onSelect(id);
        else setError("Select one patient in the directory, then confirm your selection.");
      }
    }
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      element.close();
    };
  }, [onCancel, onSelect]);

  return (
    <dialog ref={dialog} className="patient-picker" aria-labelledby="patient-picker-title" onCancel={onCancel}>
      <div className="dialog-head">
        <h2 id="patient-picker-title">Choose a synthetic patient</h2>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
      <p>Search by name or browse the pages. Check one patient, then confirm to continue to the course login.</p>
      {error && <p role="alert">{error}</p>}
      <iframe ref={frame} title="SMART Health IT R4 patient directory"
        src={directoryOrigin + "/index.html?config=r4&submitStrategy=manual"} referrerPolicy="no-referrer" />
    </dialog>
  );
}
