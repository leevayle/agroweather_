import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { ago } from "../../lib/format.js";
import { Pager } from "../../components/Pager.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../../components/States.jsx";

const stamp = (iso) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default function Audit() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const q = useQuery(`admin:audit:${page}`, () => api.get(`/admin/audit?page=${page}`), { staleMs: 10000 });
  const d = q.data;
  return (
    <section className="box" aria-labelledby="au-h">
      <div className="box-title"><div><h2 id="au-h">Activity log</h2><p>Every admin change, newest first. Passwords are never recorded.</p></div></div>
      {q.loading && <Loading label="Loading activity">{[0, 1, 2, 3].map((i) => <Skel key={i} h={40} style={{ marginTop: 10 }} />)}</Loading>}
      {q.error && !d && <ErrorState title="Could not load the activity log" error={q.error} onRetry={q.refetch} />}
      {d && d.entries.length === 0 && <EmptyState icon="list" title="Nothing logged yet">Suspending, editing or deleting a farmer will be recorded here.</EmptyState>}
      {d && d.entries.length > 0 && (
        <>
          <div className="tbl-wrap"><table className="tbl">
            <caption className="sr-only">Admin activity, newest first</caption>
            <thead><tr><th scope="col">When</th><th scope="col">Admin</th><th scope="col">Action</th><th scope="col" className="col-hide">About</th></tr></thead>
            <tbody>{d.entries.map((e) => (
              <tr key={e.id}>
                <th scope="row" style={{ fontWeight: 500 }}>{stamp(e.at)}<div className="xs muted">{ago(e.at)}</div></th>
                <td>{e.admin}</td>
                <td>{e.action}{e.detail ? <div className="xs muted">{e.detail}</div> : null}</td>
                <td className="col-hide">{e.target}</td>
              </tr>))}</tbody>
          </table></div>
          <Pager page={d.page} pages={d.pages} total={d.total} size={d.page_size} noun="entries" onPage={(p) => setParams(p === 1 ? {} : { page: p }, { replace: true })} />
        </>
      )}
    </section>
  );
}
