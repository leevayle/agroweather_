import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { ago } from "../../lib/format.js";
import { formatMed } from "../../lib/dates.js";
import { Icon } from "../../lib/icons.jsx";
import { Pager } from "../../components/Pager.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../../components/States.jsx";

const STATUS = { all: "All farmers", active: "Signed in this week", never: "Never signed in", suspended: "Suspended" };

function SortHead({ id, label, sort, dir, onSort, className }) {
  const on = sort === id;
  return (
    <th scope="col" className={className} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="sortbtn" onClick={() => onSort(id)}>
        {label}<span aria-hidden="true">{on ? (dir === "asc" ? " ▲" : " ▼") : ""}</span>
      </button>
    </th>
  );
}

export default function Users() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const status = STATUS[params.get("status")] ? params.get("status") : "all";
  const sort = ["created", "name", "login"].includes(params.get("sort")) ? params.get("sort") : "created";
  const dir = params.get("dir") === "asc" ? "asc" : "desc";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [text, setText] = useState(q);
  useEffect(() => { setText(q); }, [q]);
  const set = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v === "" || v === null || v === undefined ? next.delete(k) : next.set(k, v)));
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  };
  // Search as you type, after a short pause
  useEffect(() => {
    if (text === q) return undefined;
    const id = setTimeout(() => set({ q: text.trim() }), 350);
    return () => clearTimeout(id);
  }, [text]); // eslint-disable-line

  const qs = new URLSearchParams({ q, status, sort, dir, page }).toString();
  const res = useQuery(`admin:users:${qs}`, () => api.get(`/admin/users?${qs}`), { staleMs: 15000 });
  const d = res.data;
  const onSort = (id) => set(sort === id ? { sort: id, dir: dir === "asc" ? "desc" : "asc" } : { sort: id, dir: id === "name" ? "asc" : "desc" });
  const filtered = Boolean(q) || status !== "all";

  return (
    <section className="box" aria-labelledby="u-h">
      <div className="box-title"><div><h2 id="u-h">Farmers</h2><p>Open a farmer to edit details, suspend, reset a password or delete.</p></div></div>

      <div className="toolbar">
        <div className="field grow" style={{ minWidth: 220 }}>
          <label htmlFor="u-search" className="sr-only">Search farmers</label>
          <div className="search"><Icon name="search" size={18} />
            <input id="u-search" className="input" type="search" placeholder="Search name, email, farm or place" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="u-status" className="sr-only">Show</label>
          <select id="u-status" className="input" value={status} onChange={(e) => set({ status: e.target.value === "all" ? "" : e.target.value })}>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>

      {filtered && (
        <div className="chips" style={{ margin: "12px 0" }} aria-label="Active filters">
          {q && <button type="button" className="chip" onClick={() => set({ q: "" })}>Search: {q} <span aria-hidden="true">×</span><span className="sr-only">remove</span></button>}
          {status !== "all" && <button type="button" className="chip" onClick={() => set({ status: "" })}>{STATUS[status]} <span aria-hidden="true">×</span><span className="sr-only">remove</span></button>}
        </div>
      )}

      {res.loading && <Loading label="Loading farmers">{[0, 1, 2, 3, 4].map((i) => <Skel key={i} h={48} style={{ marginTop: 10 }} />)}</Loading>}
      {res.error && !d && <ErrorState title="Could not load farmers" error={res.error} onRetry={res.refetch} />}

      {d && d.total === 0 && (filtered ? (
        <EmptyState icon="search" title="No farmers match" action={<button type="button" className="btn" onClick={() => setParams({}, { replace: true })}>Reset filters</button>}>
          {q ? `Nobody matches “${q}”` : "Nobody matches"} {status !== "all" ? `with the filter “${STATUS[status]}”` : ""}. Check the spelling or reset the filters.
        </EmptyState>
      ) : <EmptyState icon="users" title="No farmers yet">Accounts appear here as soon as people sign up.</EmptyState>)}

      {d && d.users.length > 0 && (
        <>
          <div className="tbl-wrap">
            <table className="tbl users-tbl">
              <caption className="sr-only">Farmers, sorted by {sort} {dir === "asc" ? "ascending" : "descending"}</caption>
              <thead><tr>
                <SortHead id="name" label="Farmer" sort={sort} dir={dir} onSort={onSort} />
                <th scope="col" className="col-hide">Place</th>
                <th scope="col" className="col-hide r">Crops</th>
                <SortHead id="login" label="Last active" sort={sort} dir={dir} onSort={onSort} className="col-hide" />
                <SortHead id="created" label="Joined" sort={sort} dir={dir} onSort={onSort} className="col-hide2" />
                <th scope="col">Status</th>
              </tr></thead>
              <tbody>
                {d.users.map((u) => (
                  <tr key={u.id}>
                    <th scope="row">
                      <Link to={`/admin/users/${u.id}`} className="rowlink">{u.first_name}</Link>
                      <div className="xs muted">{u.email}</div>
                    </th>
                    <td className="col-hide">{u.location || <span className="muted">Not set</span>}{u.farm_name && <div className="xs muted">{u.farm_name}</div>}</td>
                    <td className="col-hide r num">{u.crops}</td>
                    <td className="col-hide">{u.last_login_at ? ago(u.last_login_at) : <span className="muted">Never</span>}</td>
                    <td className="col-hide2 num">{formatMed(u.created_at.slice(0, 10))}</td>
                    <td>{u.disabled ? <span className="tag bad">Suspended</span> : u.is_admin ? <span className="tag admin-tag">Admin</span> : <span className="tag ok">Active</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={d.page} pages={d.pages} total={d.total} size={d.page_size} noun={filtered ? "matching farmers" : "farmers"} onPage={(p) => set({ page: p })} />
        </>
      )}
    </section>
  );
}
