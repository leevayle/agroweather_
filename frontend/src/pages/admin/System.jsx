import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { useToast } from "../../lib/toast.jsx";
import { ago } from "../../lib/format.js";
import { formatMed } from "../../lib/dates.js";
import { Icon } from "../../lib/icons.jsx";
import { ErrorState, Loading, Skel } from "../../components/States.jsx";

const uptime = (s) => (s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} hr ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 86400)} days ${Math.floor((s % 86400) / 3600)} hr`);
const LABELS = { users: "Farmers", plantings: "Crops", calendar_tasks: "Calendar tasks", weather_readings: "Weather readings", contact_messages: "Messages", audit_entries: "Activity entries" };

function Row({ name, ok, detail, warn }) {
  return (
    <li className="status-row">
      <span className={`tag ${ok ? "ok" : warn ? "warn" : "bad"}`}><span className="dot" />{ok ? "OK" : warn ? "Not set" : "Problem"}</span>
      <div><strong>{name}</strong><div className="xs muted">{detail}</div></div>
    </li>
  );
}

export default function System() {
  const toast = useToast();
  const [starting, setStarting] = useState(false);
  const q = useQuery("admin:system", () => api.get("/admin/system"), { staleMs: 5000 });
  const d = q.data;
  const refreshing = d?.forecast.refreshing || starting;

  // While the forecast rebuilds, check again every few seconds
  useEffect(() => {
    if (!refreshing) return undefined;
    const id = setInterval(q.refetch, 4000);
    return () => clearInterval(id);
  }, [refreshing]); // eslint-disable-line
  useEffect(() => { if (starting && d && !d.forecast.refreshing && d.forecast.ready) setStarting(false); }, [d, starting]);

  const refresh = async () => {
    setStarting(true);
    try { await api.post("/admin/system/forecast/refresh"); toast("Forecast refresh started. It takes about a minute."); q.refetch(); }
    catch (e) { setStarting(false); toast(e.message, { tone: "bad" }); }
  };

  if (q.loading) return <Loading label="Loading system status"><Skel h={200} /><Skel h={160} style={{ marginTop: 16 }} /></Loading>;
  if (q.error && !d) return <section className="box"><ErrorState title="Could not load system status" error={q.error} onRetry={q.refetch} /></section>;

  return (
    <div className="stack">
      <section className="box" aria-labelledby="sv-h">
        <div className="box-title"><h2 id="sv-h">Services</h2><button type="button" className="btn small" onClick={q.refetch} aria-busy={q.refreshing || undefined}><Icon name="refresh" size={16} />Refresh</button></div>
        <ul className="status-list">
          <Row name="Server" ok detail={`Version ${d.api.version}, Python ${d.api.python}, running for ${uptime(d.api.uptime_seconds)}`} />
          <Row name="Database" ok={d.mongodb.status === "online"} detail={d.mongodb.status === "online" ? `MongoDB answered in ${d.mongodb.ping_ms} ms` : "MongoDB is not answering"} />
          <Row name="Station data link (MQTT)" ok={d.mqtt.connected} detail={d.mqtt.connected ? "Connected to the broker" : "Not connected. New station readings are not arriving."} />
          <Row name="AI tips and chat (Gemini)" ok={d.services.gemini} warn={!d.services.gemini} detail={d.services.gemini ? `Model ${d.services.gemini_model}` : "GEMINI_API_KEY is not set"} />
          <Row name="Contact email" ok={d.services.email} warn={!d.services.email} detail={d.services.email ? "Messages are also emailed to you" : "SMTP is not set. Messages are still saved in the inbox."} />
        </ul>
      </section>

      <section className="box" aria-labelledby="fc-h">
        <div className="box-title">
          <div><h2 id="fc-h">Forecast</h2><p>The 7-day forecast is rebuilt every day. Rebuild it by hand if the numbers look stale.</p></div>
          <button type="button" className="btn" onClick={refresh} disabled={refreshing} aria-busy={refreshing || undefined}>
            {refreshing ? <span className="spin" aria-hidden="true" /> : <Icon name="refresh" size={18} />}{refreshing ? "Rebuilding" : "Rebuild forecast"}
          </button>
        </div>
        {d.forecast.ready ? (
          <dl className="defs">
            <div><dt>Covers</dt><dd>{formatMed(d.forecast.start_date)} to {formatMed(d.forecast.end_date)}</dd></div>
            <div><dt>Built</dt><dd>{d.forecast.generated_at ? ago(d.forecast.generated_at) : "Unknown"}</dd></div>
            <div><dt>Days</dt><dd className="num">{d.forecast.count}</dd></div>
          </dl>
        ) : <div className="banner warn" role="status"><span className="grow">The forecast is not ready yet. It is built in the background after a restart.</span></div>}
      </section>

      <section className="box" aria-labelledby="dt-h">
        <h2 id="dt-h" style={{ marginBottom: 12 }}>Stored data</h2>
        <dl className="defs">{Object.entries(d.counts).map(([k, v]) => <div key={k}><dt>{LABELS[k] || k}</dt><dd className="num">{v.toLocaleString()}</dd></div>)}</dl>
      </section>
    </div>
  );
}
