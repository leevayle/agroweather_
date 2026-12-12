import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { formatMed } from "../lib/dates.js";
import { ErrorSummary, SubmitButton, TextField } from "../components/Field.jsx";
import { Dialog } from "../components/Dialog.jsx";
import { Icon } from "../lib/icons.jsx";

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

const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

function ProfileForm() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const saved = { first_name: user.first_name || "", farm_name: user.farm_name || "", location: user.location || "", acres: user.acres || "" };
  const [f, setF] = useState(saved);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const summary = useRef(null);

  const dirty = Object.keys(saved).some((k) => f[k].trim() !== saved[k]);
  const rules = {
    first_name: (v) => (!v.trim() ? "Enter your first name." : null),
    acres: (v) => {
      if (!v.trim()) return null;
      const n = Number(v.trim());
      return Number.isFinite(n) && n > 0 && n <= 100000 ? null : "Enter the size as a number of acres, for example 2.5.";
    },
  };
  const check = (n, v = f[n]) => { const m = rules[n] ? rules[n](v) : null; setErrors((e) => ({ ...e, [n]: m })); return m; };
  const set = (n) => (e) => { setF({ ...f, [n]: e.target.value }); if (errors[n]) check(n, e.target.value); };

  const submit = async (e) => {
    e.preventDefault();
    const bad = ["first_name", "acres"].map((k) => check(k)).filter(Boolean);
    if (bad.length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try {
      const changes = {};
      Object.keys(saved).forEach((k) => { if (f[k].trim() !== saved[k]) changes[k] = f[k].trim(); });
      const next = await api.patch("/auth/me", changes);
      setUser(next);
      setF({ first_name: next.first_name || "", farm_name: next.farm_name || "", location: next.location || "", acres: next.acres || "" });
      toast("Your details were saved.");
    } catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <ErrorSummary errors={{ first_name: errors.first_name, acres: errors.acres }} innerRef={summary} />
      {failure && <div className="banner bad" role="alert">{failure} Your changes are kept.</div>}
      <div className="form-grid">
        <TextField id="first_name" label="First name" autoComplete="given-name" value={f.first_name} error={errors.first_name} onChange={set("first_name")} onBlur={() => check("first_name")} />
        <TextField id="farm_name" label="Farm name" optional autoComplete="organization" value={f.farm_name} onChange={set("farm_name")} />
        <TextField id="location" label="Village or town" optional value={f.location} onChange={set("location")} />
        <TextField id="acres" label="Farm size in acres" optional inputMode="decimal" value={f.acres} error={errors.acres} onChange={set("acres")} onBlur={() => check("acres")} />
      </div>
      <div className="locked">
        <Icon name="lock" size={18} />
        <div>
          <strong>{user.email}</strong>
          <p className="xs muted">Your email is how you sign in, so it can’t be edited here. To change it, <Link to="/help">write to us</Link>.</p>
        </div>
      </div>
      <div className="row">
        <SubmitButton busy={busy} busyText="Saving">Save changes</SubmitButton>
        {dirty && !busy && <button type="button" className="btn" onClick={() => { setF(saved); setErrors({}); setFailure(null); }}>Undo changes</button>}
        {dirty && !busy && <span className="xs muted" role="status">You have unsaved changes.</span>}
      </div>
    </form>
  );
}

function DeleteDialog({ open, onClose, onDeleted }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const close = () => { if (busy) return; setPassword(""); setError(null); setFailure(null); onClose(); };
  const submit = async (e) => {
    e.preventDefault();
    if (!password) { setError("Enter your password to confirm."); return; }
    setBusy(true); setFailure(null);
    try { await api.post("/auth/me/delete", { password }); onDeleted(); }
    catch (err) {
      if (err.status === 400) setError("That password is not correct. Try again."); else setFailure(err.message);
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={close} busy={busy} title="Delete your account?"
      description="This cannot be undone."
      footer={<>
        <button type="button" className="btn" onClick={close} disabled={busy}>Keep my account</button>
        <button type="submit" form="delete-form" className="btn danger solid" aria-busy={busy || undefined} onClick={(e) => { if (busy) e.preventDefault(); }}>
          {busy && <span className="spin" aria-hidden="true" />}{busy ? "Deleting" : "Delete account permanently"}
        </button>
      </>}>
      <form id="delete-form" className="form" onSubmit={submit} noValidate>
        <div>
          <p className="small">These will be erased for good:</p>
          <ul className="why" style={{ color: "var(--ink)" }}>
            <li>Your profile and sign-in</li>
            <li>All your crops and planting dates</li>
            <li>Your calendar tasks</li>
          </ul>
          <p className="small" style={{ marginTop: 8 }}>You can <strong>download your data</strong> first from the Account page. Weather station readings are shared and are not removed.</p>
        </div>
        {failure && <div className="banner bad" role="alert">{failure}</div>}
        <TextField id="delete-password" label="Your password" type="password" autoComplete="current-password" autoFocus value={password} error={error}
          onChange={(e) => { setPassword(e.target.value); setError(null); }} />
      </form>
    </Dialog>
  );
}

function DataAndDeletion() {
  const { logout } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const download = async () => {
    setExporting(true);
    try {
      const data = await api.get("/auth/me/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `agroweather-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      toast("Your data was downloaded.");
    } catch (err) { toast(`Could not download your data. ${err.message}`, { tone: "bad" }); }
    finally { setExporting(false); }
  };

  return (
    <>
      <section className="box" aria-labelledby="data-h">
        <div className="row between">
          <div><h2 id="data-h">Your data</h2><p className="small muted">A file with your profile, crops and calendar tasks.</p></div>
          <button type="button" className="btn" onClick={download} aria-busy={exporting || undefined}>
            {exporting ? <span className="spin" aria-hidden="true" /> : <Icon name="download" size={18} />}Download my data
          </button>
        </div>
      </section>
      <section className="box danger-zone" aria-labelledby="del-h">
        <div className="row between">
          <div><h2 id="del-h">Delete account</h2><p className="small muted" style={{ maxWidth: "52ch" }}>Permanently erase your account, crops and calendar. You will be asked for your password.</p></div>
          <button type="button" className="btn danger" onClick={() => setOpen(true)} aria-haspopup="dialog"><Icon name="trash" size={18} />Delete my account</button>
        </div>
      </section>
      <DeleteDialog open={open} onClose={() => setOpen(false)}
        onDeleted={() => { setOpen(false); logout(); toast("Your account was deleted. Thank you for using AgroWeather."); }} />
    </>
  );
}

export default function Account() {
  const { user, logout } = useAuth();
  return (
    <div className="stack">
      <header className="page-head acct-head">
        <span className="avatar" aria-hidden="true">{initials(user.first_name)}</span>
        <div>
          <h1>{user.first_name}</h1>
          <p className="muted">{user.email}{user.created_at ? `. Member since ${formatMed(user.created_at.slice(0, 10))}` : ""}</p>
        </div>
      </header>
      <section className="box" aria-labelledby="p-h">
        <h2 id="p-h" style={{ marginBottom: 12 }}>Your details</h2>
        <ProfileForm />
      </section>
      <div className="grid two">
        <section className="box" aria-labelledby="s-h"><h2 id="s-h" style={{ marginBottom: 12 }}>Weather station</h2><StationForm /></section>
        <section className="box" aria-labelledby="pw-h"><h2 id="pw-h" style={{ marginBottom: 12 }}>Password</h2><PasswordForm /></section>
      </div>
      <section className="box"><div className="row between"><div><h2>Sign out</h2><p className="small muted">Saved crops and tasks stay in your account.</p></div><button type="button" className="btn" onClick={logout}>Sign out</button></div></section>
      <DataAndDeletion />
    </div>
  );
}
