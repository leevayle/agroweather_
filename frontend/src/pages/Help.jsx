import { useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { ErrorSummary, Field, SubmitButton, TextField } from "../components/Field.jsx";

const FAQ = [
  ["Where does the forecast come from?", "A machine-learning model trained on Kisii weather records predicts temperature, rain, wind and pressure for each day. The first few days are the most reliable. Months further out use the average of past years, because nobody can forecast single days that far ahead."],
  ["What does the fit score mean?", "It is a score from 0 to 100 for how well a crop suits the expected weather over its whole growing period. Above 85 is a strong fit. Between 50 and 70 means possible, but watch the rain closely."],
  ["Why does the advisor ask for a planting date?", "The date shows how old each crop is. A bean planted beside maize must go in within the first weeks, before the maize shades it. Without a date the advisor cannot tell if it is too late."],
  ["The weather card says it is waiting for data", "The station has not sent a reading yet. Check that it is powered, in range of WiFi, and that the station code in your account matches the one on your device."],
  ["The page says the server is waking up", "The free server sleeps when nobody uses it. The first request can take up to a minute. After that it is fast."],
  ["Does it work without internet?", "You can open the app and see the last data it loaded. Saving changes and getting new advice needs a connection."],
];

export default function Help() {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: user.first_name || "", email: user.email || "", phone: "", message: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [sent, setSent] = useState(false);
  const summary = useRef(null);
  const rules = {
    name: (v) => (!v.trim() ? "Enter your name." : null),
    email: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? "Enter an email like name@example.com." : null),
    message: (v) => (!v.trim() ? "Write your message." : null),
  };
  const check = (n, v = f[n]) => { const m = rules[n](v); setErrors((e) => ({ ...e, [n]: m })); return m; };
  const set = (n) => (e) => { setF({ ...f, [n]: e.target.value }); if (errors[n]) check(n, e.target.value); };

  const submit = async (e) => {
    e.preventDefault();
    const bad = Object.keys(rules).map((k) => check(k)).filter(Boolean);
    if (bad.length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try {
      await api.post("/contact", { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() || null, message: f.message.trim() });
      setSent(true); setF({ ...f, message: "" }); toast("Message sent. We will reply by email.");
    } catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <header className="page-head"><div><h1>Help and contact</h1></div></header>
      <section className="box" aria-labelledby="faq-h">
        <h2 id="faq-h" style={{ marginBottom: 12 }}>Common questions</h2>
        <div className="faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p className="small">{a}</p></details>)}</div>
      </section>
      <section className="box" aria-labelledby="ct-h">
        <h2 id="ct-h" style={{ marginBottom: 12 }}>Still stuck? Write to us</h2>
        {sent && <div className="banner info" role="status" style={{ marginBottom: 16 }}>Your message was sent. You can send another below.</div>}
        <form className="form" onSubmit={submit} noValidate style={{ maxWidth: 560 }}>
          <ErrorSummary errors={errors} innerRef={summary} />
          {failure && <div className="banner bad" role="alert">{failure} Your message is kept.</div>}
          <div className="form-grid">
            <TextField id="name" label="Name" autoComplete="name" value={f.name} error={errors.name} onChange={set("name")} onBlur={() => check("name")} />
            <TextField id="email" label="Email address" type="email" autoComplete="email" value={f.email} error={errors.email} onChange={set("email")} onBlur={() => check("email")} />
          </div>
          <TextField id="phone" label="Phone" optional type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} />
          <Field label="Message" id="message" error={errors.message}>
            {(a) => <textarea className="input" {...a} value={f.message} onChange={set("message")} onBlur={() => check("message")} maxLength={5000} />}
          </Field>
          <div><SubmitButton busy={busy} busyText="Sending">Send message</SubmitButton></div>
        </form>
      </section>
    </div>
  );
}
