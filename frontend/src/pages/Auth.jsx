import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import { Logo } from "../lib/icons.jsx";
import { ErrorSummary, SubmitButton, TextField } from "../components/Field.jsx";
import { ServerWaking } from "../components/States.jsx";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function Aside() {
  return (
    <aside className="auth-aside">
      <div className="stripes" />
      <div className="auth-aside-inner">
        <div className="brand"><Logo size={38} /> AgroWeather</div>
        <h1 className="auth-title">
          Know _ <mark className="mk land">What works</mark>for <mark className="mk plant">Your farm</mark> and your <mark className="mk harvest">local weather</mark>.
        </h1>
        <p className="auth-lede">
          Weather from a station near you, a forecast built on local records, and crop advice that follows
          what you have already planted.
        </p>
      </div>
    </aside>
  );
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const summary = useRef(null);

  const check = (name, v = f[name]) => {
    let m = null;
    if (name === "email") m = !v.trim() ? "Enter your email address." : !EMAIL.test(v.trim()) ? "Enter an email like name@example.com." : null;
    if (name === "password") m = !v ? "Enter your password." : null;
    setErrors((e) => ({ ...e, [name]: m }));
    return m;
  };

  const submit = async (e) => {
    e.preventDefault();
    const bad = { email: check("email"), password: check("password") };
    if (bad.email || bad.password) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try {
      await login(f.email.trim(), f.password);
      nav(loc.state?.from || "/", { replace: true });
    } catch (err) { setFailure(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <Aside />
      <main className="auth-main">
        <form className="form auth-form" onSubmit={submit} noValidate>
          <h1>Sign in</h1>
          <ServerWaking />
          <ErrorSummary errors={errors} innerRef={summary} />
          {failure && <div className="banner bad" role="alert">{failure}</div>}
          <TextField id="email" label="Email address" type="email" autoComplete="email" inputMode="email" value={f.email} error={errors.email}
            onChange={(e) => { setF({ ...f, email: e.target.value }); if (errors.email) check("email", e.target.value); }}
            onBlur={() => check("email")} />
          <TextField id="password" label="Password" type="password" autoComplete="current-password" value={f.password} error={errors.password}
            onChange={(e) => { setF({ ...f, password: e.target.value }); if (errors.password) check("password", e.target.value); }}
            onBlur={() => check("password")} />
          <SubmitButton busy={busy} busyText="Signing in">Sign in</SubmitButton>
          <p className="small">New to AgroWeather? <Link to="/signup">Create an account</Link></p>
        </form>
      </main>
    </div>
  );
}

export function Signup() {
  const { signup } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ first_name: "", email: "", password: "", farm_name: "", location: "Kisii", acres: "", station_code: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const summary = useRef(null);

  const rules = {
    first_name: (v) => (!v.trim() ? "Enter your first name." : null),
    email: (v) => (!v.trim() ? "Enter your email address." : !EMAIL.test(v.trim()) ? "Enter an email like name@example.com." : null),
    password: (v) => (v.length < 6 ? "Use at least 6 characters. A short phrase you will remember works well." : null),
    station_code: (v) => (v && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v.trim()) ? "Use letters, numbers, hyphens or underscores, for example station_01." : null),
  };
  const check = (name, v = f[name]) => { const m = rules[name] ? rules[name](v) : null; setErrors((e) => ({ ...e, [name]: m })); return m; };
  const set = (name) => (e) => { setF({ ...f, [name]: e.target.value }); if (errors[name]) check(name, e.target.value); };

  const submit = async (e) => {
    e.preventDefault();
    const bad = Object.keys(rules).map((k) => check(k)).filter(Boolean);
    if (bad.length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try {
      await signup({
        first_name: f.first_name.trim(), email: f.email.trim(), password: f.password,
        farm_name: f.farm_name.trim(), location: f.location.trim(), acres: f.acres.trim(),
        crops: [], station_code: f.station_code.trim() || null,
      });
      nav("/", { replace: true });
    } catch (err) { setFailure(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <Aside />
      <main className="auth-main">
        <form className="form auth-form" onSubmit={submit} noValidate>
          <h1>Create your account</h1>
          <ServerWaking />
          <ErrorSummary errors={errors} innerRef={summary} />
          {failure && <div className="banner bad" role="alert">{failure} Your entries are kept.</div>}
          <TextField id="first_name" label="First name" autoComplete="given-name" value={f.first_name} error={errors.first_name} onChange={set("first_name")} onBlur={() => check("first_name")} />
          <TextField id="email" label="Email address" type="email" autoComplete="email" inputMode="email" value={f.email} error={errors.email} onChange={set("email")} onBlur={() => check("email")} />
          <TextField id="password" label="Password" type="password" autoComplete="new-password" hint="At least 6 characters." value={f.password} error={errors.password} onChange={set("password")} onBlur={() => check("password")} />
          <div className="form-grid">
            <TextField id="farm_name" label="Farm name" optional autoComplete="organization" value={f.farm_name} onChange={set("farm_name")} />
            <TextField id="location" label="Village or town" optional value={f.location} onChange={set("location")} />
            <TextField id="acres" label="Farm size in acres" optional inputMode="decimal" value={f.acres} onChange={set("acres")} />
            <TextField id="station_code" label="Station code" optional hint="Leave empty to use the shared Kisii station." value={f.station_code} error={errors.station_code} onChange={set("station_code")} onBlur={() => check("station_code")} />
          </div>
          <SubmitButton busy={busy} busyText="Creating account">Create account</SubmitButton>
          <p className="small">Already have an account? <Link to="/login">Sign in</Link></p>
        </form>
      </main>
    </div>
  );
}
