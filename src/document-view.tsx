import { readDocument, type Document } from "./share-document";
export function DocumentView({ doc }: { doc: Document }) {
  const { id, name, rows, ehrFields, reported } = readDocument(doc);
  return (
    <div data-testid="preview" aria-live="polite">
      <h3>{name}</h3>
      <small>Patient ID {id}</small>
      <p>
        {ehrFields} clinical source fields reused · {reported} patient-reported
        responses
      </p>
      {rows.map((r) => (
        <article key={r.key}>
          <span className="eyebrow">{r.source}</span>
          <h4>{r.title}</h4>
          <dl>
            {r.details.map(([k, v], i) => (
              <div key={i}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
      <details>
        <summary>Exact FHIR document</summary>
        <pre className="document-json">{JSON.stringify(doc, null, 2)}</pre>
      </details>
    </div>
  );
}
