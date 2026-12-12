import { useMemo, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useQuery } from "../lib/cache.js";
import { ago, compass, minutesSince, num } from "../lib/format.js";
import { Icon } from "../lib/icons.jsx";
import { LineChart } from "../components/Charts.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../components/States.jsx";

const PAGE = 20;
const stamp = (iso) => new Date(iso.endsWith("Z") || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`).getTime();

export default function Station() {
  const { user } = useAuth();
  const id = user.station_code || "station_01";
  const hist = useQuery(`history:${id}`, () => api.get(`/weather/history?station_id=${encodeURIComponent(id)}&limit=120`), { staleMs: 60000 });
  const health = useQuery("health", () => api.get("/health", { auth: false }), { staleMs: 30000 });
  const [shown, setShown] = useState(PAGE);

  const rows = hist.data?.readings || [];
  const series = useMemo(() => {
    const asc = [...rows].reverse().filter((r) => r.timestamp);
    const pick = (field, d = 1) => asc.filter((r) => r[field] != null).map((r) => ({ t: stamp(r.timestamp), y: Number(Number(r[field]).toFixed(d)) }));
    return { temp: pick("temperature_c"), hum: pick("humidity_percent", 0), rain: pick("rainfall_mm") };
  }, [rows]);

  const last = rows[0];
  const status = !last ? "none" : minutesSince(last.timestamp) > 30 ? "old" : "live";

  return (
    <div className="stack">
      <header className="page-head">
        <div><h1>Weather station</h1><p className="muted">Readings your station sent recently. Station code: <strong>{id}</strong>.</p></div>
        <button type="button" className="btn small" onClick={() => { hist.refetch(); health.refetch(); }} aria-busy={hist.refreshing || undefined}><Icon name="refresh" size={16} />Refresh</button>
      </header>

      <section className="box" aria-labelledby="st-h">
        <h2 id="st-h" style={{ marginBottom: 12 }}>System status</h2>
        <ul className="chips">
          <li className={`tag ${status === "live" ? "ok" : "warn"}`}><span className="dot" />Station: {status === "live" ? `sending, last ${ago(last.timestamp)}` : status === "old" ? `quiet, last ${ago(last.timestamp)}` : "no readings yet"}</li>
          {health.data ? (<>
            <li className={`tag ${health.data.api === "online" ? "ok" : "bad"}`}><span className="dot" />Server: {health.data.api}</li>
            <li className={`tag ${health.data.mongodb === "online" ? "ok" : "bad"}`}><span className="dot" />Database: {health.data.mongodb}</li>
            <li className={`tag ${health.data.mqtt === "connected" ? "ok" : "warn"}`}><span className="dot" />Data link: {health.data.mqtt}</li>
          </>) : health.error ? <li className="tag bad">Server status unavailable</li> : <li><Skel h={24} w={200} /></li>}
        </ul>
      </section>

      {hist.loading && <Loading label="Loading readings"><Skel h={180} /><Skel h={180} style={{ marginTop: 16 }} /></Loading>}
      {hist.error && !hist.data && <section className="box"><ErrorState title="Could not load readings" error={hist.error} onRetry={hist.refetch} /></section>}
      {hist.data && rows.length === 0 && <section className="box"><EmptyState icon="station" title="No readings yet">When the station sends its first reading, charts and the table appear here. Check that it is powered and in range of WiFi.</EmptyState></section>}

      {rows.length > 1 && (
        <>
          <section className="box" aria-labelledby="c1"><h2 id="c1" style={{ marginBottom: 8 }}>How warm has it been?</h2><LineChart points={series.temp} unit="°C" label="Temperature" color="var(--d-temp)" /></section>
          <div className="grid two">
            <section className="box" aria-labelledby="c2"><h2 id="c2" style={{ marginBottom: 8 }}>How humid has it been?</h2><LineChart points={series.hum} unit="%" label="Humidity" color="var(--d-humid)" /></section>
            <section className="box" aria-labelledby="c3"><h2 id="c3" style={{ marginBottom: 8 }}>How much rain has fallen?</h2><LineChart points={series.rain} unit="mm" label="Rainfall" color="var(--d-rain)" zero /></section>
          </div>
          <section className="box" aria-labelledby="t-h">
            <h2 id="t-h" style={{ marginBottom: 12 }}>All readings</h2>
            <div className="tbl-wrap">
              <table className="tbl">
                <caption className="sr-only">Latest station readings, newest first</caption>
                <thead><tr><th scope="col">When</th><th scope="col" className="r">°C</th><th scope="col" className="r">Humidity %</th><th scope="col" className="r">Rain mm</th><th scope="col" className="r col-hide">Wind km/h</th><th scope="col" className="col-hide">From</th><th scope="col" className="r col-hide">hPa</th></tr></thead>
                <tbody>
                  {rows.slice(0, shown).map((r, i) => (
                    <tr key={i}>
                      <th scope="row" style={{ fontWeight: 500 }}>{new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(stamp(r.timestamp))}</th>
                      <td className="r num">{num(r.temperature_c, 1)}</td><td className="r num">{num(r.humidity_percent)}</td><td className="r num">{num(r.rainfall_mm, 1)}</td>
                      <td className="r num col-hide">{num(r.wind_speed_kmh, 1)}</td><td className="col-hide">{compass(r.wind_direction_deg)}</td><td className="r num col-hide">{num(r.pressure_hpa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row between" style={{ marginTop: 12 }}>
              <p className="xs muted" aria-live="polite">Showing {Math.min(shown, rows.length)} of {rows.length} readings.</p>
              {shown < rows.length && <button type="button" className="btn small" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more</button>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
