import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { ago } from "../../lib/format.js";
import { Icon } from "../../lib/icons.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../../components/States.jsx";

export default function Stations() {
  const q = useQuery("admin:stations", () => api.get("/admin/stations"), { staleMs: 15000, refreshMs: 60000 });
  const list = q.data?.stations;
  return (
    <section aria-labelledby="st-h">
      <div className="row between" style={{ marginBottom: 16 }}>
        <div><h2 id="st-h">Weather stations</h2><p className="small muted">A station is online if it sent a reading in the last 10 minutes.</p></div>
        <button type="button" className="btn small" onClick={q.refetch} aria-busy={q.refreshing || undefined}><Icon name="refresh" size={16} />Refresh</button>
      </div>
      {q.loading && <Loading label="Loading stations"><div className="grid two"><Skel h={190} /><Skel h={190} /></div></Loading>}
      {q.error && !list && <div className="box"><ErrorState title="Could not load stations" error={q.error} onRetry={q.refetch} /></div>}
      {list && list.length === 0 && <div className="box"><EmptyState icon="station" title="No stations yet">A station appears here after it sends its first reading.</EmptyState></div>}
      {list && list.length > 0 && (
        <div className="grid two">
          {list.map((s) => (
            <article key={s.station_id} className="box">
              <div className="row between" style={{ alignItems: "flex-start" }}>
                <div><h3>{s.name}</h3><p className="xs muted">Code: {s.station_id}</p></div>
                {s.unknown ? <span className="tag warn">No data</span> : s.online ? <span className="tag ok"><span className="dot" />Online</span> : <span className="tag bad"><span className="dot" />Offline</span>}
              </div>
              {s.unknown ? (
                <p className="small" style={{ marginTop: 12 }}>{s.users} {s.users === 1 ? "farmer uses" : "farmers use"} this code, but no station has sent readings under it. The code may be mistyped, or the device is not set up yet.</p>
              ) : (
                <>
                  <dl className="defs" style={{ marginTop: 14 }}>
                    <div><dt>Last reading</dt><dd>{s.last_seen ? ago(s.last_seen) : "Never"}</dd></div>
                    <div><dt>Readings in 24 hours</dt><dd className="num">{s.readings_24h}</dd></div>
                    <div><dt>Readings in total</dt><dd className="num">{s.readings_total}</dd></div>
                    <div><dt>Farmers using it</dt><dd className="num">{s.users}</dd></div>
                  </dl>
                  {s.latest && <p className="xs muted" style={{ marginTop: 12 }}>Latest: {s.latest.temperature_c ?? "--"} °C, {s.latest.humidity_percent ?? "--"}% humidity, {s.latest.rainfall_mm ?? "--"} mm rain.</p>}
                  {!s.online && s.last_seen && <p className="small warn-text" style={{ marginTop: 8 }}>No reading for a while. Check power, WiFi and the MQTT link.</p>}
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
