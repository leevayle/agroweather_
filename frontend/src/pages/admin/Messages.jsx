import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { useToast } from "../../lib/toast.jsx";
import { ago } from "../../lib/format.js";
import { Icon } from "../../lib/icons.jsx";
import { Tabs, TabPanel } from "../../components/Tabs.jsx";
import { Pager } from "../../components/Pager.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../../components/States.jsx";

function Message({ m, onToggle, onDelete }) {
  const [open, setOpen] = useState(false);
  const long = m.message.length > 220;
  return (
    <li className={`msg-card ${m.handled ? "handled" : ""}`}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <strong>{m.name}</strong> <span className="xs muted">{ago(m.at)}</span>
          <div className="xs muted">{m.email}{m.phone ? `. ${m.phone}` : ""}</div>
        </div>
        {m.handled ? <span className="tag ok"><Icon name="check" size={14} />Handled{m.handled_by ? ` by ${m.handled_by.split("@")[0]}` : ""}</span> : <span className="tag warn">New</span>}
      </div>
      <p className={`msg-text small ${!open && long ? "clamp" : ""}`}>{m.message}</p>
      {long && <button type="button" className="btn quiet small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Read all"}</button>}
      <div className="row" style={{ marginTop: 10 }}>
        <a className="btn small primary" href={`mailto:${m.email}?subject=${encodeURIComponent("Your AgroWeather message")}&body=${encodeURIComponent(`Hello ${m.name},\n\n\n`)}`}><Icon name="mail" size={16} />Reply by email</a>
        <button type="button" className="btn small" onClick={() => onToggle(m)}><Icon name="check" size={16} />{m.handled ? "Reopen" : "Mark as handled"}</button>
        <button type="button" className="btn small quiet danger" onClick={() => onDelete(m)} aria-label={`Delete message from ${m.name}`}><Icon name="trash" size={16} /></button>
      </div>
    </li>
  );
}

export default function Messages() {
  const [params, setParams] = useSearchParams();
  const tab = ["new", "handled", "all"].includes(params.get("status")) ? params.get("status") : "new";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const toast = useToast();
  const q = useQuery(`admin:messages:${tab}:${page}`, () => api.get(`/admin/messages?status=${tab}&page=${page}`), { staleMs: 10000 });
  const d = q.data;

  const toggle = async (m) => {
    try { await api.patch(`/admin/messages/${m.id}`, { handled: !m.handled }); toast(m.handled ? "Message reopened." : "Marked as handled."); q.refetch(); }
    catch (e) { toast(`Could not update the message. ${e.message}`, { tone: "bad" }); }
  };
  const remove = (m) => {
    let undone = false;
    q.mutate((x) => ({ ...x, messages: x.messages.filter((y) => y.id !== m.id), total: x.total - 1 }));
    toast(`Message from ${m.name} deleted.`, {
      action: { label: "Undo", onClick: () => { undone = true; q.refetch(); } },
      onClose: async () => { if (undone) return; try { await api.del(`/admin/messages/${m.id}`); q.refetch(); } catch (e) { toast(`Could not delete it. ${e.message}`, { tone: "bad" }); q.refetch(); } },
    });
  };

  return (
    <div>
      <Tabs label="Message status" value={tab} idPrefix="msg" onChange={(id) => setParams(id === "new" ? {} : { status: id }, { replace: true })}
        tabs={[{ id: "new", label: "New", count: d?.new_count }, { id: "handled", label: "Handled" }, { id: "all", label: "All" }]} />
      <TabPanel value={tab} idPrefix="msg">
        <section className="box" aria-label="Messages from farmers">
          {q.loading && <Loading label="Loading messages">{[0, 1, 2].map((i) => <Skel key={i} h={96} style={{ marginTop: 10 }} />)}</Loading>}
          {q.error && !d && <ErrorState title="Could not load messages" error={q.error} onRetry={q.refetch} />}
          {d && d.messages.length === 0 && (
            tab === "new" ? <EmptyState icon="check" title="Inbox is clear">New messages from the Help page appear here.</EmptyState>
              : <EmptyState icon="mail" title={tab === "handled" ? "Nothing handled yet" : "No messages yet"}>Messages sent from the Help page are kept here.</EmptyState>
          )}
          {d && d.messages.length > 0 && (
            <>
              <ul className="msgs">{d.messages.map((m) => <Message key={m.id} m={m} onToggle={toggle} onDelete={remove} />)}</ul>
              <Pager page={d.page} pages={d.pages} total={d.total} size={d.page_size} noun="messages" onPage={(p) => setParams({ ...(tab === "new" ? {} : { status: tab }), page: p }, { replace: true })} />
            </>
          )}
        </section>
      </TabPanel>
    </div>
  );
}
