import { useId, useRef, useState } from "react";
import { DATE_FORMAT_HELP, addDays, diffDays, formatMed, parseDate, toFieldText, today } from "../lib/dates.js";
import { Icon } from "../lib/icons.jsx";

export function Field({ label, hint, error, warning, optional, children, id, className = "" }) {
  const auto = useId();
  const fid = id || auto;
  const hintId = `${fid}-hint`;
  const errId = `${fid}-err`;
  const describedBy = [hint && hintId, error && errId, warning && !error && `${fid}-warn`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={fid}>
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      {children({ id: fid, "aria-describedby": describedBy, "aria-invalid": error ? "true" : undefined })}
      {hint && <span id={hintId} className="hint">{hint}</span>}
      {error && <span id={errId} className="error-text">{error}</span>}
      {warning && !error && <span id={`${fid}-warn`} className="warn-text">{warning}</span>}
    </div>
  );
}

export function TextField({ label, hint, error, warning, optional, className, inputClass = "", ...input }) {
  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} className={className} id={input.id}>
      {(a11y) => <input className={`input ${inputClass}`} {...a11y} {...input} />}
    </Field>
  );
}

/**
 * Date entry: typing is always possible and tolerant of formats; the
 * calendar is an extra. onChange(iso, errorMessage).
 */
export function DateField({ label, value, onChange, error, required, max = today(), hint = DATE_FORMAT_HELP, withPresets = true, id }) {
  const [text, setText] = useState(() => toFieldText(value));
  const [localError, setLocalError] = useState(null);
  const [localWarning, setLocalWarning] = useState(null);
  const picker = useRef(null);

  const commit = (raw) => {
    const result = parseDate(raw);
    setLocalWarning(null);
    if (result.empty) {
      const msg = required ? "Enter the date." : null;
      setLocalError(msg); onChange("", msg); return;
    }
    if (result.error) { setLocalError(result.error); onChange("", result.error); return; }
    if (max && result.iso > max) {
      const msg = "This date is in the future. Use the day you planted.";
      setLocalError(msg); onChange("", msg); return;
    }
    if (diffDays(today(), result.iso) > 1095) setLocalWarning("That is more than 3 years ago. Check the year.");
    setLocalError(null);
    setText(toFieldText(result.iso));
    onChange(result.iso, null);
  };

  const setIso = (iso) => { setText(toFieldText(iso)); commit(toFieldText(iso)); };
  const shown = error || localError;

  return (
    <Field label={label} hint={hint} error={shown} warning={localWarning} id={id}>
      {(a11y) => (
        <>
          <div className="input-row">
            <input
              className="input" inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY"
              value={text} {...a11y}
              onChange={(e) => {
                setText(e.target.value);
                // While typing, only clear an error that is already showing
                if (localError) {
                  const r = parseDate(e.target.value);
                  if (r.iso && (!max || r.iso <= max)) { setLocalError(null); onChange(r.iso, null); }
                }
              }}
              onBlur={(e) => commit(e.target.value)}
            />
            <button
              type="button" className="btn" aria-label="Pick from calendar"
              onClick={() => { const el = picker.current; if (el && el.showPicker) el.showPicker(); else if (el) el.click(); }}
            >
              <Icon name="calendar" />
            </button>
            <input
              ref={picker} type="date" tabIndex={-1} aria-hidden="true" max={max}
              style={{ position: "absolute", opacity: 0, width: 0, height: 0, pointerEvents: "none" }}
              value={value || ""} onChange={(e) => e.target.value && setIso(e.target.value)}
            />
          </div>
          {withPresets && (
            <div className="chips" style={{ marginTop: 2 }}>
              <button type="button" className="chip" onClick={() => setIso(today())}>Today</button>
              <button type="button" className="chip" onClick={() => setIso(addDays(today(), -1))}>Yesterday</button>
              <button type="button" className="chip" onClick={() => setIso(addDays(today(), -7))}>A week ago</button>
            </div>
          )}
          {value && !shown && <span className="hint">{formatMed(value)}</span>}
        </>
      )}
    </Field>
  );
}

export function ErrorSummary({ errors, innerRef }) {
  const entries = Object.entries(errors).filter(([, v]) => v);
  if (!entries.length) return null;
  return (
    <div className="summary" role="alert" tabIndex={-1} ref={innerRef}>
      <h2>{entries.length === 1 ? "Fix this to continue" : `Fix these ${entries.length} things to continue`}</h2>
      <ul>
        {entries.map(([id, message]) => (
          <li key={id}>
            <a href={`#${id}`} onClick={(e) => { e.preventDefault(); const el = document.getElementById(id); if (el) el.focus(); }}>
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SubmitButton({ busy, children, busyText, ...rest }) {
  // Stays enabled: pressing it shows what is missing. Only a double submit is blocked.
  return (
    <button type="submit" className="btn primary" aria-busy={busy || undefined}
      onClick={(e) => { if (busy) e.preventDefault(); }} {...rest}>
      {busy && <span className="spin" aria-hidden="true" />}
      {busy ? busyText || "Saving" : children}
    </button>
  );
}
