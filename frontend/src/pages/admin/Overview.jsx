import { useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { BarsChart } from "../../components/Charts.jsx";
import { ErrorState, Loading, Skel } from "../../components/States.jsx";
import { ago } from "../../lib/format.js";
import { formatShort } from "../../lib/dates.js";
import { Icon } from "../../lib/icons.jsx";

function Tile({ label, value, note, to }) {
  const body = (
    <>
      <div className="tile-value num">{value}</div>
      <div className="tile-label">{label}</div>
      {note && <div className="xs muted">{note}</div>}
    </>
  );
  return to ? <Link to={to} className="tile link">{body}</Link> : <div className="tile">{body}</div>;
}

function Ranked({ rows, labelKey, empty }) {
  if (!rows.length) return <p className="small muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ol className="ranked">
      {rows.map((r) => (
        <li key={r[labelKey]}>
          <span className="ranked-name">{r[labelKey]}</span>
          <span className="ranked-bar" aria-hidden="true"><i style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="num">{r.count}</span>
        </li>
      ))}
    </ol>
  );
}

export default function Overview() {
  const { overview: q } = useOutletContext();
  const [table, setTable] = useState(false);
  const d = q.data;
  const bars = useMemo(() => (d ? d.signups.map((s) => ({ key: s.date, value: s.count, label: formatShort(s.date), tip: `${formatShort(s.date)}: ${s.count} new` })) : []), [d]);

  if (q.loading) return <Loading label="Loading overview"><div className="grid three"><Skel h={96} /><Skel h={96} /><Skel h={96} /></div><Skel h={220} style={{ marginTop: 16 }} /></Loading>;
  if (q.error && !d) return <section className="box"><ErrorState title="Could not load the overview" error={q.error} onRetry={q.refetch} /></section>;

  const t = d.totals;
  const attention = [];
  if (t.messages_new) attention.push({ to: "/admin/messages", text: `${t.messages_new} unanswered ${t.messages_new === 1 ? "message" : "messages"}` });
  if (t.stations && t.stations_online < t.stations) attention.push({ to: "/admin/stations", text: `${t.stations - t.stations_online} of ${t.stations} stations offline` });
  if (t.suspended) attention.push({ to: "/admin/users?status=suspended", text: `${t.suspended} suspended ${t.suspended === 1 ? "account" : "accounts"}` });

  return (
    <div className="stack">
      <section aria-label="Key numbers" className="tiles">
        <Tile label="Farmers" value={t.users} note={`${t.new_30d} joined in 30 days`} to="/admin/users" />
        <Tile label="Joined this week" value={t.new_7d} />
        <Tile label="Signed in this week" value={t.active_7d} note={t.users ? `${Math.round((t.active_7d / t.users) * 100)}% of farmers` : null} to="/admin/users?status=active" />
        <Tile label="Crops growing" value={t.growing} />
        <Tile label="Open calendar tasks" value={t.tasks_open} />
        <Tile label="Stations online" value={`${t.stations_online} of ${t.stations}`} to="/admin/stations" />
      </section>

      <section className="box" aria-labelledby="att-h">
        <h2 id="att-h" style={{ marginBottom: 10 }}>Needs your attention</h2>
        {attention.length === 0 ? (
          <p className="small row" style={{ gap: 8 }}><span className="tag ok"><Icon name="check" size={14} />All clear</span> No unanswered messages, offline stations or suspended accounts.</p>
        ) : (
          <ul className="attention">{attention.map((a) => <li key={a.to}><Link to={a.to}>{a.text}<Icon name="chevR" size={16} /></Link></li>)}</ul>
        )}
      </section>

      <section className="box" aria-labelledby="su-h">
        <div className="box-title">
          <div><h2 id="su-h">New farmers per day</h2><p>Last 30 days. {t.new_30d} joined in total.</p></div>
          <button type="button" className="btn small" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Show chart" : "Show as table"}</button>
        </div>
        {!table ? <BarsChart items={bars} label="New farmers per day for the last 30 days" /> : (
          <div className="tbl-wrap" style={{ maxHeight: 320, overflow: "auto" }}>
            <table className="tbl"><caption className="sr-only">New farmers per day</caption>
              <thead><tr><th scope="col">Day</th><th scope="col" className="r">New farmers</th></tr></thead>
              <tbody>{[...d.signups].reverse().map((s) => <tr key={s.date}><th scope="row" style={{ fontWeight: 500 }}>{formatShort(s.date)}</th><td className="r num">{s.count}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid two">
        <section className="box" aria-labelledby="tc-h"><h2 id="tc-h" style={{ marginBottom: 12 }}>Crops farmers grow most</h2><Ranked rows={d.top_crops} labelKey="crop" empty="No crops have been added yet." /></section>
        <section className="box" aria-labelledby="tp-h"><h2 id="tp-h" style={{ marginBottom: 12 }}>Where farmers are</h2><Ranked rows={d.top_places} labelKey="place" empty="Nobody has entered a place yet." /></section>
      </div>

      <p className="xs muted">Last weather reading: {d.last_reading ? `${ago(d.last_reading.at)} from ${d.last_reading.station}` : "none yet"}.
        {" "}<button type="button" className="btn quiet small" onClick={q.refetch} aria-busy={q.refreshing || undefined}>Refresh</button></p>
    </div>
  );
}
