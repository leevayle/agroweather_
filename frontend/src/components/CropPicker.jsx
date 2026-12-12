import { useMemo, useState } from "react";
import { CATEGORY_LABEL } from "../lib/crops.js";

/** Search a list of crops, or use a name of your own when the crop is not listed. */
export function CropPicker({ catalog, value, onChange, error, id = "crop-search", exclude = [] }) {
  const [q, setQ] = useState("");
  const text = q.trim().toLowerCase();
  const list = useMemo(
    () => catalog.filter((c) => !exclude.includes(c.name.toLowerCase()) && (!text || c.name.toLowerCase().includes(text))),
    [catalog, text, exclude],
  );
  const groups = useMemo(() => {
    const out = {};
    list.forEach((c) => { (out[c.cat] ||= []).push(c); });
    return out;
  }, [list]);
  const exact = catalog.some((c) => c.name.toLowerCase() === text);

  return (
    <div className="field">
      <label htmlFor={id}>Crop</label>
      <input
        id={id} className="input" type="search" autoComplete="off" placeholder="Search, for example maize"
        value={q} onChange={(e) => setQ(e.target.value)} aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-err` : `${id}-count`}
      />
      <span id={`${id}-count`} className="hint" aria-live="polite">
        {value ? `Selected: ${value}` : `${list.length} ${list.length === 1 ? "crop" : "crops"} shown`}
      </span>
      <div style={{ maxHeight: 220, overflow: "auto", border: "1.5px solid var(--hair)", borderRadius: 10, padding: 10, background: "#fff" }}>
        {Object.entries(groups).map(([cat, items]) => (
          <div key={cat} style={{ marginBottom: 10 }}>
            <p className="xs muted" style={{ marginBottom: 6, fontWeight: 600 }}>{CATEGORY_LABEL[cat] || cat}</p>
            <div className="chips">
              {items.map((c) => (
                <button key={c.id} type="button" className="chip" aria-pressed={value === c.name} onClick={() => onChange(c.name)}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        ))}
        {!list.length && <p className="small muted">No listed crop matches “{q}”.</p>}
        {text && !exact && (
          <button type="button" className="btn small" style={{ marginTop: 6 }} aria-pressed={value === q.trim()} onClick={() => onChange(q.trim())}>
            Use “{q.trim()}” as my own crop
          </button>
        )}
      </div>
      {error && <span id={`${id}-err`} className="error-text">{error}</span>}
    </div>
  );
}
