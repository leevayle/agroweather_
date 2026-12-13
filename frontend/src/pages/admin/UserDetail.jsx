import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { useToast } from "../../lib/toast.jsx";
import { ago } from "../../lib/format.js";
import { formatMed, formatShort } from "../../lib/dates.js";
import { Icon } from "../../lib/icons.jsx";
import { Dialog } from "../../components/Dialog.jsx";
import { ErrorSummary, SubmitButton, TextField } from "../../components/Field.jsx";
import { ErrorState, Loading, Skel } from "../../components/States.jsx";

const initials = (n = "") => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

function Details({ u, onSaved }) {
  const toast = useToast();
  const saved = { first_name: u.first_name || "", farm_name: u.farm_name || "", location: u.location || "", acres: u.acres || "", station_code: u.station_code || "" };
  const [f, setF] = useState(saved);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const summary = useRef(null);
  const dirty = Object.keys(saved).some((k) => f[k].trim() !== saved[k]);
  const rules = {
    first_name: (v) => (!v.trim() ? "Enter a first name." : null),
    acres: (v) => (!v.trim() || (Number(v) > 0 && Number(v) <= 100000) ? null : "Enter a number of acres, for example 2.5."),
    station_code: (v) => (!v.trim() || /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v.trim()) ? null : "Use letters, numbers, hyphens or underscores."),
  };
  const check = (n, v = f[n]) => { const m = rules[n] ? rules[n](v) : null; setErrors((e) => ({ ...e, [n]: m })); return m; };
  const set = (n) => (e) => { setF({ ...f, [n]: e.target.value }); if (errors[n]) check(n, e.target.value); };

  const submit = async (e) => {
    e.preventDefault();
    if (Object.keys(rules).map((k) => check(k)).filter(Boolean).length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try {
      const changes = {};
      Object.keys(saved).forEach((k) => { if (f[k].trim() !== saved[k]) changes[k] = f[k].trim(); });
      onSaved(await api.patch(`/admin/users/${u.id}`, changes));
      toast(`${u.first_name}’s details were saved.`);
    } catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <ErrorSummary errors={{ first_name: errors.first_name, acres: errors.acres, station_code: errors.station_code }} innerRef={summary} />
      {failure && <div className="banner bad" role="alert">{failure} Your changes are kept.</div>}
      <div className="form-grid">
        <TextField id="a-first" label="First name" value={f.first_name} error={errors.first_name} onChange={set("first_name")} onBlur={() => check("first_name")} />
        <TextField id="a-farm" label="Farm name" optional value={f.farm_name} onChange={set("farm_name")} />
        <TextField id="a-place" label="Village or town" optional value={f.location} onChange={set("location")} />
        <TextField id="a-acres" label="Farm size in acres" optional inputMode="decimal" value={f.acres} error={errors.acres} onChange={set("acres")} onBlur={() => check("acres")} />
        <TextField id="a-station" label="Station code" optional hint="Empty means the shared Kisii station." value={f.station_code} error={errors.station_code} onChange={set("station_code")} onBlur={() => check("station_code")} />
      </div>
      <div className="locked"><Icon name="lock" size={18} /><div><strong>{u.email}</strong><p className="xs muted">Email is the farmer’s sign-in and can’t be edited.</p></div></div>
      <div className="row">
        <SubmitButton busy={busy} busyText="Saving">Save changes</SubmitButton>
        {dirty && !busy && <button type="button" className="btn" onClick={() => { setF(saved); setErrors({}); }}>Undo changes</button>}
      </div>
    </form>
  );
}

function Actions({ u, onChanged }) {
  const toast = useToast();
  const nav = useNavigate();
  const [dlg, setDlg] = useState(null); // "suspend" | "reset" | "delete"
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [temp, setTemp] = useState(null);
  const [typed, setTyped] = useState("");
  const [copied, setCopied] = useState(false);
  const close = () => { if (busy) return; setDlg(null); setTemp(null); setTyped(""); setFailure(null); setCopied(false); };

  const run = async (fn) => { setBusy(true); setFailure(null); try { await fn(); } catch (e) { setFailure(e.message); } finally { setBusy(false); } };
  const suspend = () => run(async () => {
    onChanged(await api.patch(`/admin/users/${u.id}`, { disabled: !u.disabled }));
    toast(u.disabled ? `${u.first_name} can sign in again.` : `${u.first_name} is suspended and signed out.`);
    close();
  });
  const reset = () => run(async () => { setTemp((await api.post(`/admin/users/${u.id}/reset-password`)).temporary_password); });
  const del = () => run(async () => {
    await api.post(`/admin/users/${u.id}/delete`, { email: typed });
    toast(`${u.first_name}’s account was deleted.`);
    nav("/admin/users", { replace: true });
  });
  const copy = async () => {
    try { await navigator.clipboard.writeText(temp); setCopied(true); } catch { setCopied(false); toast("Copy failed. Select the password and copy it by hand.", { tone: "bad" }); }
  };

  if (u.is_admin) return <p className="small muted">This is an admin account. Admins change their own password from the Account page, and cannot be suspended or deleted here.</p>;

  return (
    <>
      <ul className="actions">
        <li><div><strong>{u.disabled ? "Reinstate account" : "Suspend account"}</strong><p className="small muted">{u.disabled ? "Lets this farmer sign in again." : "Blocks sign-in and signs them out. Their data is kept."}</p></div>
          <button type="button" className="btn" onClick={() => setDlg("suspend")}>{u.disabled ? "Reinstate" : "Suspend"}</button></li>
        <li><div><strong>Reset password</strong><p className="small muted">Makes a temporary password you give to the farmer.</p></div>
          <button type="button" className="btn" onClick={() => setDlg("reset")}>Reset password</button></li>
        <li className="danger-row"><div><strong>Delete account</strong><p className="small muted">Permanently erases this farmer, their crops and calendar.</p></div>
          <button type="button" className="btn danger" onClick={() => setDlg("delete")}><Icon name="trash" size={18} />Delete account</button></li>
      </ul>

      <Dialog open={dlg === "suspend"} onClose={close} busy={busy} title={u.disabled ? `Reinstate ${u.first_name}?` : `Suspend ${u.first_name}?`}
        description={u.disabled ? "They will be able to sign in again with their current password." : "They will be signed out and cannot sign in until you reinstate them. Nothing is deleted."}
        footer={<><button type="button" className="btn" autoFocus onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary" onClick={suspend} aria-busy={busy || undefined}>{busy && <span className="spin" aria-hidden="true" />}{u.disabled ? "Reinstate account" : "Suspend account"}</button></>}>
        {failure && <div className="banner bad" role="alert">{failure}</div>}
      </Dialog>

      <Dialog open={dlg === "reset"} onClose={close} busy={busy} title={temp ? "Temporary password" : `Reset ${u.first_name}’s password?`}
        description={temp ? "Shown once. Give it to the farmer and ask them to change it on the Account page." : "Their current password stops working at once."}
        footer={temp ? <button type="button" className="btn primary" onClick={close}>Done</button> : <><button type="button" className="btn" autoFocus onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary" onClick={reset} aria-busy={busy || undefined}>{busy && <span className="spin" aria-hidden="true" />}Make temporary password</button></>}>
        {failure && <div className="banner bad" role="alert">{failure}</div>}
        {temp && (
          <div className="temp-pass">
            <code aria-label="Temporary password">{temp}</code>
            <button type="button" className="btn small" onClick={copy}><Icon name={copied ? "check" : "copy"} size={16} />{copied ? "Copied" : "Copy"}</button>
          </div>
        )}
      </Dialog>

      <Dialog open={dlg === "delete"} onClose={close} busy={busy} title={`Delete ${u.first_name}’s account?`}
        description={`This erases ${u.crops} growing ${u.crops === 1 ? "crop" : "crops"}, ${u.tasks} calendar ${u.tasks === 1 ? "task" : "tasks"} and the sign-in. It cannot be undone.`}
        footer={<><button type="button" className="btn" onClick={close} disabled={busy}>Cancel</button>
          <button type="submit" form="del-user" className="btn danger solid" aria-busy={busy || undefined}>{busy && <span className="spin" aria-hidden="true" />}Delete account permanently</button></>}>
        <form id="del-user" className="form" onSubmit={(e) => { e.preventDefault(); if (typed.trim().toLowerCase() === u.email) del(); else setFailure("The email you typed does not match."); }}>
          {failure && <div className="banner bad" role="alert">{failure}</div>}
          <TextField id="del-email" label={`Type ${u.email} to confirm`} autoComplete="off" autoFocus value={typed} onChange={(e) => { setTyped(e.target.value); setFailure(null); }} />
        </form>
      </Dialog>
    </>
  );
}

export default function UserDetail() {
  const { id } = useParams();
  const q = useQuery(`admin:user:${id}`, () => api.get(`/admin/users/${id}`), { staleMs: 5000 });
  const d = q.data;
  const u = d?.user;

  return (
    <div className="stack">
      <p><Link to="/admin/users" className="backlink"><Icon name="chevL" size={16} />All farmers</Link></p>
      {q.loading && <Loading label="Loading farmer"><Skel h={70} w="50%" /><Skel h={260} style={{ marginTop: 16 }} /></Loading>}
      {q.error && !d && <section className="box"><ErrorState title={q.error.status === 404 ? "This farmer no longer exists" : "Could not load this farmer"} error={q.error} onRetry={q.error.status === 404 ? null : q.refetch} /></section>}
      {u && (
        <>
          <header className="acct-head page-head">
            <span className="avatar" aria-hidden="true">{initials(u.first_name)}</span>
            <div>
              <h1>{u.first_name}</h1>
              <p className="muted">{u.email}</p>
              <p className="row" style={{ gap: 8, marginTop: 6 }}>
                {u.disabled ? <span className="tag bad">Suspended</span> : u.is_admin ? <span className="tag admin-tag">Admin</span> : <span className="tag ok">Active</span>}
                <span className="xs muted">Joined {formatMed(u.created_at.slice(0, 10))}. Last active {u.last_login_at ? ago(u.last_login_at) : "never"}.</span>
              </p>
            </div>
          </header>

          <section className="box" aria-labelledby="d-h"><h2 id="d-h" style={{ marginBottom: 12 }}>Details</h2><Details key={JSON.stringify([u.first_name, u.farm_name, u.location, u.acres, u.station_code])} u={u} onSaved={(next) => q.mutate(next)} /></section>
          <section className="box" aria-labelledby="ac-h"><h2 id="ac-h" style={{ marginBottom: 12 }}>Account actions</h2><Actions u={u} onChanged={(next) => q.mutate(next)} /></section>

          <div className="grid two">
            <section className="box" aria-labelledby="cr-h">
              <h2 id="cr-h" style={{ marginBottom: 12 }}>Crops ({d.plantings.length})</h2>
              {d.plantings.length === 0 ? <p className="small muted">No crops added.</p> : (
                <div className="tbl-wrap"><table className="tbl"><caption className="sr-only">Crops</caption>
                  <thead><tr><th scope="col">Crop</th><th scope="col">Planted</th><th scope="col">Status</th></tr></thead>
                  <tbody>{d.plantings.map((p) => <tr key={p.id}><th scope="row" style={{ fontWeight: 500 }}>{p.crop}</th><td className="num">{p.planting_date ? formatShort(p.planting_date) : <span className="muted">No date</span>}</td><td>{p.status === "harvested" ? "Harvested" : "Growing"}</td></tr>)}</tbody></table></div>
              )}
            </section>
            <section className="box" aria-labelledby="tk-h">
              <h2 id="tk-h" style={{ marginBottom: 12 }}>Calendar tasks ({d.tasks.length})</h2>
              {d.tasks.length === 0 ? <p className="small muted">No tasks.</p> : (
                <div className="tbl-wrap"><table className="tbl"><caption className="sr-only">Calendar tasks</caption>
                  <thead><tr><th scope="col">Task</th><th scope="col">Day</th><th scope="col">Status</th></tr></thead>
                  <tbody>{d.tasks.map((t) => <tr key={t.id}><th scope="row" style={{ fontWeight: 500 }}>{t.activity}</th><td className="num">{t.date ? formatShort(t.date) : <span className="muted">None</span>}</td><td>{t.status === "completed" ? "Done" : "Planned"}</td></tr>)}</tbody></table></div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
