import { useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { formatMed } from "../lib/dates.js";
import { ErrorSummary, SubmitButton, TextField } from "../components/Field.jsx";

function StationForm() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState(user.station_code || "");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const check = (v) => { const m = !v.trim() ? "Enter your station code, for example station_01." : /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v.trim()) ? null : "Use letters, numbers, hyphens or underscores only."; setError(m); return m; };
  const submit = async (e) => {
    e.preventDefault();
    if (check(code)) return;
    setBusy(true); setFailure(null);
    try { setUser(await api.put("/auth/me/station", { station_code: code.trim() })); toast(`Station set to ${code.trim()}.`); }
    catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="form" onSubmit={submit} noValidate>
      {failure && <div className="banner bad" role="alert">{failure}</div>}
      <TextField id="station" label="Station code" value={code} error={error} hint="Today and the weather station page show this station’s readings."
        onChange={(e) => { setCode(e.target.value); if (error) check(e.target.value); }} onBlur={() => check(code)} />
      <div><SubmitButton busy={busy} busyText="Saving">Save station</SubmitButton></div>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [f, setF] = useState({ cur: "", next: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const summary = useRef(null);
  const rules = {
    cur: (v) => (!v ? "Enter your current password." : null),
    next: (v, all = f) => (v.length < 6 ? "Use at least 6 characters." : v === all.cur ? "Choose a password different from the current one." : null),
  };
  const check = (n, v = f[n]) => { const m = rules[n](v); setErrors((e) => ({ ...e, [n]: m })); return m; };
  const submit = async (e) => {
    e.preventDefault();
    const bad = [check("cur"), check("next")].filter(Boolean);
    if (bad.length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try { await api.put("/auth/me/password", { current_password: f.cur, new_password: f.next }); setF({ cur: "", next: "" }); toast("Password changed."); }
    catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="form" onSubmit={submit} noValidate>
      <ErrorSummary errors={{ cur: errors.cur, next: errors.next }} innerRef={summary} />
      {failure && <div className="banner bad" role="alert">{failure}</div>}
      <TextField id="cur" label="Current password" type="password" autoComplete="current-password" value={f.cur} error={errors.cur}
        onChange={(e) => { setF({ ...f, cur: e.target.value }); if (errors.cur) check("cur", e.target.value); }} onBlur={() => check("cur")} />
      <TextField id="next" label="New password" type="password" autoComplete="new-password" hint="At least 6 characters." value={f.next} error={errors.next}
        onChange={(e) => { setF({ ...f, next: e.target.value }); if (errors.next) check("next", e.target.value); }} onBlur={() => check("next")} />
      <div><SubmitButton busy={busy} busyText="Changing">Change password</SubmitButton></div>
    </form>
  );
}

export default function Account() {
  const { user, logout } = useAuth();
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Account</h1></div></header>
      <section className="box" aria-labelledby="p-h">
        <h2 id="p-h" style={{ marginBottom: 12 }}>Your details</h2>
        <dl className="defs">
          <div><dt>Name</dt><dd>{user.first_name}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Farm</dt><dd>{user.farm_name || "Not set"}</dd></div>
          <div><dt>Place</dt><dd>{user.location || "Not set"}</dd></div>
          <div><dt>Size</dt><dd>{user.acres ? `${user.acres} acres` : "Not set"}</dd></div>
          <div><dt>Member since</dt><dd>{user.created_at ? formatMed(user.created_at.slice(0, 10)) : "Not set"}</dd></div>
        </dl>
      </section>
      <div className="grid two">
        <section className="box" aria-labelledby="s-h"><h2 id="s-h" style={{ marginBottom: 12 }}>Weather station</h2><StationForm /></section>
        <section className="box" aria-labelledby="pw-h"><h2 id="pw-h" style={{ marginBottom: 12 }}>Password</h2><PasswordForm /></section>
      </div>
      <section className="box"><div className="row between"><div><h2>Sign out</h2><p className="small muted">Saved crops and tasks stay in your account.</p></div><button type="button" className="btn" onClick={logout}>Sign out</button></div></section>
    </div>
  );
}
