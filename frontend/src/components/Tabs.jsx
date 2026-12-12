import { useRef } from "react";

/** Tabs for equal-ranking views of one page. The selected tab lives in the URL (see usage). */
export function Tabs({ tabs, value, onChange, label, idPrefix = "tab" }) {
  const refs = useRef({});
  const move = (index) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    onChange(next.id);
    refs.current[next.id]?.focus();
  };
  const onKey = (e, i) => {
    if (e.key === "ArrowRight") { e.preventDefault(); move(i + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); move(i - 1); }
    else if (e.key === "Home") { e.preventDefault(); move(0); }
    else if (e.key === "End") { e.preventDefault(); move(tabs.length - 1); }
  };
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.id} type="button" role="tab" className="tab"
          id={`${idPrefix}-${t.id}`} aria-controls={`${idPrefix}-panel`}
          aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1}
          ref={(el) => { refs.current[t.id] = el; }}
          onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}{t.count !== undefined ? ` (${t.count})` : ""}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ value, idPrefix = "tab", children }) {
  return <div role="tabpanel" id={`${idPrefix}-panel`} aria-labelledby={`${idPrefix}-${value}`}>{children}</div>;
}
