import { useEffect, useState } from "react";
import { isSlow, subscribeSlow } from "../lib/api.js";
import { Icon } from "../lib/icons.jsx";

export const Skel = ({ w = "100%", h = 16, style }) => <span className="skel" style={{ width: w, height: h, ...style }} />;

export function Loading({ label = "Loading", children }) {
  return (
    <div aria-busy="true">
      <span className="sr-only" role="status">{label}</span>
      {children}
    </div>
  );
}

export function ErrorState({ title = "Could not load this", error, onRetry, compact }) {
  return (
    <div className={compact ? "banner bad" : "state"} role="alert">
      {!compact && <Icon name="alert" size={32} />}
      <div className={compact ? "grow" : undefined}>
        <h2 style={compact ? { fontSize: "1rem" } : undefined}>{title}</h2>
        <p style={compact ? { color: "inherit" } : undefined}>{error?.message || "Check your connection and try again."}</p>
      </div>
      {onRetry && <button type="button" className="btn small" onClick={onRetry}><Icon name="refresh" size={16} />Reload</button>}
    </div>
  );
}

export function EmptyState({ icon = "seed", title, children, action }) {
  return (
    <div className="state">
      <Icon name={icon} size={36} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Shown while a request takes long: free-tier servers sleep and need up to a minute to start. */
export function ServerWaking() {
  const [slow, setSlow] = useState(isSlow());
  useEffect(() => subscribeSlow(setSlow), []);
  if (!slow) return <div aria-live="polite" className="sr-only" />;
  return (
    <div className="banner info" role="status" style={{ marginBottom: 16 }}>
      <span className="spin" aria-hidden="true" style={{ marginTop: 3 }} />
      <span className="grow">The server is waking up. This can take up to a minute the first time. Your data is safe.</span>
    </div>
  );
}

export function StaleNote({ updatedAt, refreshing, onReload }) {
  if (!updatedAt) return null;
  const age = Date.now() - updatedAt;
  if (age < 10 * 60000 && !refreshing) return null;
  return (
    <span className="xs muted row" style={{ gap: 6 }}>
      {refreshing ? <><span className="spin" aria-hidden="true" style={{ width: 12, height: 12 }} /> Updating</> : (
        <>Showing saved data <button type="button" className="btn quiet small" onClick={onReload}>Reload</button></>
      )}
    </span>
  );
}
