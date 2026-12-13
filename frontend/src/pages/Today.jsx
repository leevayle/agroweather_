import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useQuery } from "../lib/cache.js";
import { usePlantings } from "../lib/plantings.js";
import { compass, minutesSince, ago, num, dash } from "../lib/format.js";
import { formatLong, weekday, formatShort, today } from "../lib/dates.js";
import { Icon } from "../lib/icons.jsx";
import { ForecastChart } from "../components/Charts.jsx";
import { EmptyState, ErrorState, Loading, Skel, StaleNote } from "../components/States.jsx";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

function Kpi({ icon, label, value, unit, note }) {
  return (
    <div className="kpi">
      <Icon name={icon} />
      <div>
        <div className="kpi-value num">{value}<span className="kpi-unit">{value === dash ? "" : unit}</span></div>
        <div className="kpi-label">{label}</div>
        {note && <div className="xs muted">{note}</div>}
      </div>
    </div>
  );
}

function LiveReading({ station }) {
  const path = `/weather/current${station ? `?station_id=${encodeURIComponent(station)}` : ""}`;
  const q = useQuery(`current:${station || "default"}`, () => api.get(path), { staleMs: 5000, refreshMs: 10000 });
  const w = q.data?.weather;
  const waiting = q.data?.status === "waiting_for_data";
  const offline = q.data?.status === "offline";
  const old = q.data?.timestamp ? minutesSince(q.data.timestamp) : null;
  const live = q.data?.status === "online"
    && old !== null
    && old >= 0
    && old * 60 <= 15;
  const stale = old !== null && old > 30;
  const statusLabel = waiting
    ? "Waiting for data"
    : offline
      ? "Station offline"
      : live
        ? "Live"
        : q.data?.timestamp
          ? "Last reading"
          : "Status unavailable";

  return (
    <section className="box hero" aria-labelledby="live-h">
      <div className="stripes" />
      <div className="hero-body">
        <div className="row between">
          <h2 id="live-h">At your station now</h2>
          <span className={`tag ${live ? "ok" : "warn"}`}>
            <span className="dot" />{statusLabel}
          </span>
        </div>

        {q.loading && <Loading label="Loading station reading"><Skel h={72} w={180} style={{ margin: "16px 0" }} /><Skel h={56} /></Loading>}
        {q.error && !q.data && <ErrorState compact title="Could not load the station reading" error={q.error} onRetry={q.refetch} />}

        {q.data && waiting && (
          <p className="hero-wait">The station has not sent a reading yet. When it does, it will appear here. The forecast below still works.</p>
        )}

        {q.data && !waiting && w && (
          <>
            <div className="hero-temp">
              <span className="hero-num num">{num(w.temperature_c, 1)}</span>
              <span className="hero-deg">°C</span>
              <div className="hero-cond">
                <Icon name={w.day_night === "night" ? "moon" : "sun"} />
                <span>{w.rain_status ? w.rain_status.charAt(0).toUpperCase() + w.rain_status.slice(1) : w.day_night === "night" ? "Night" : "Day"}</span>
              </div>
            </div>
            <div className="kpis">
              <Kpi icon="drop" label="Humidity" value={num(w.humidity_percent)} unit="%" />
              <Kpi icon="rain" label="Rain" value={num(w.rainfall_mm, 1)} unit="mm" />
              <Kpi icon="wind" label="Wind" value={num(w.wind_speed_kmh, 1)} unit="km/h" note={w.wind_direction_deg != null ? `from ${compass(w.wind_direction_deg)}` : null} />
              <Kpi icon="gauge" label="Pressure" value={num(w.pressure_hpa)} unit="hPa" />
            </div>
            <p className="xs hero-asof">
              As of {ago(q.data.timestamp)}.
              {stale && " The station may be offline or out of signal."}{" "}
              <StaleNote updatedAt={q.updatedAt} refreshing={q.refreshing} onReload={q.refetch} />
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function ForecastSection() {
  const [table, setTable] = useState(false);
  const q = useQuery("forecast7", async () => {
    const r = await api.get("/forecast?days=7");
    return r.forecast.map((d) => ({
      date: d.date, min: d.temperature.min_c, max: d.temperature.max_c, avg: d.temperature.avg_c,
      rain: d.rainfall.amount_mm, prob: d.rainfall.probability, wind: d.wind_speed, pressure: d.pressure_hpa,
    }));
  }, { staleMs: 600000 });

  // The server builds the forecast in the background after a restart.
  useEffect(() => {
    if (q.error?.status === 503) { const id = setTimeout(q.refetch, 15000); return () => clearTimeout(id); }
    return undefined;
  }, [q.error]); // eslint-disable-line

  const days = q.data;
  const summary = useMemo(() => {
    if (!days?.length) return "";
    const wet = days.filter((d) => d.rain >= 1);
    const total = Math.round(days.reduce((s, d) => s + d.rain, 0));
    const hot = days.reduce((a, b) => (b.max > a.max ? b : a));
    return `Rain is likely on ${wet.length} of the next ${days.length} days, about ${total} mm in total. Warmest is ${weekday(hot.date)} at ${Math.round(hot.max)}°C.`;
  }, [days]);

  return (
    <section className="box" aria-labelledby="fc-h">
      <div className="box-title">
        <div>
          <h2 id="fc-h">Rain and temperature this week</h2>
          {days?.length > 0 && <p>{formatShort(days[0].date)} to {formatShort(days[days.length - 1].date)}. Days further out are less certain.</p>}
        </div>
        {days?.length > 0 && <button type="button" className="btn small" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Show chart" : "Show as table"}</button>}
      </div>
      {q.loading && <Loading label="Loading forecast"><Skel h={260} /></Loading>}
      {q.error && !days && (
        q.error.status === 503
          ? <div className="banner info" role="status"><span className="spin" aria-hidden="true" /><span className="grow">The forecast is being prepared after a server restart. It will appear here in about a minute.</span></div>
          : <ErrorState compact title="Could not load the forecast" error={q.error} onRetry={q.refetch} />
      )}
      {days && days.length === 0 && <p className="small muted">The forecast has no days to show yet. Try again in a minute.</p>}
      {days?.length > 0 && (
        <>
          <p className="small" style={{ marginBottom: 12 }}>{summary}</p>
          {!table ? <ForecastChart days={days} /> : (
            <div className="tbl-wrap">
              <table className="tbl">
                <caption className="sr-only">Seven-day forecast</caption>
                <thead><tr><th scope="col">Day</th><th scope="col" className="r">Low °C</th><th scope="col" className="r">High °C</th><th scope="col" className="r">Rain mm</th><th scope="col" className="r">Chance</th><th scope="col" className="r col-hide">Wind km/h</th></tr></thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d.date}><th scope="row">{weekday(d.date)} {formatShort(d.date)}</th><td className="r num">{num(d.min, 1)}</td><td className="r num">{num(d.max, 1)}</td><td className="r num">{num(d.rain, 1)}</td><td className="r num">{Math.round(d.prob * 100)}%</td><td className="r num col-hide">{num(d.wind, 1)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function PlantNow({ user }) {
  const plan = useQuery(`advisor-plan:${user.id}`, () => api.get("/advisor/plan"), { staleMs: 120000 });
  const top = plan.data?.plant_now?.slice(0, 4);
  return (
    <section className="box" aria-labelledby="pn-h">
      <div className="box-title">
        <div><h2 id="pn-h">Good crops to plant now</h2><p>Chosen from this week’s forecast and the usual rain for the next months.</p></div>
        <Link className="btn small" to="/advisor">Open crop advisor</Link>
      </div>
      {plan.loading && <Loading label="Loading suggestions"><Skel h={44} /></Loading>}
      {plan.error && !plan.data && <ErrorState compact title="Could not load suggestions" error={plan.error} onRetry={plan.refetch} />}
      {top && top.length > 0 && (
        <ul className="chips">
          {top.map((c) => <li key={c.id}><Link className="chip" to={`/advisor?tab=now#${c.id}`}>{c.name}<span className="muted xs"> {c.days} days</span></Link></li>)}
        </ul>
      )}
      {top && top.length === 0 && <p className="small muted">Nothing scores well to plant this week. Check the next months in the advisor.</p>}
    </section>
  );
}

export default function Today() {
  const { user } = useAuth();
  const { plantings, loading: pl } = usePlantings();

  return (
    <div className="stack" style={{ "--gap": "24px" }}>
      <header className="page-head">
        <div>
          <h1>{greeting()}, {user.first_name}</h1>
          <p className="muted">{formatLong(today())}{user.farm_name ? `. ${user.farm_name}` : ""}</p>
        </div>
      </header>
      <LiveReading station={user.station_code} />
      <ForecastSection />
      {!pl && plantings && plantings.length === 0 ? (
        <section className="box">
          <EmptyState icon="seed" title="Add your first crop" action={<Link to="/crops?add=1" className="btn primary"><Icon name="plus" size={18} />Add a crop</Link>}>
            Tell AgroWeather what you have planted and when. The advisor then suggests what to plant beside it and when to harvest.
          </EmptyState>
        </section>
      ) : null}
      <PlantNow user={user} />
    </div>
  );
}
