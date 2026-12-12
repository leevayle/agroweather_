import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useQuery } from "../lib/cache.js";
import { usePlantings } from "../lib/plantings.js";
import { activityKind, KIND_LABEL } from "../lib/crops.js";
import { addDays, daysInMonth, formatLong, formatShort, fromISO, monthName, toISO, today } from "../lib/dates.js";
import { useToast } from "../lib/toast.jsx";
import { Icon } from "../lib/icons.jsx";
import { Dialog, ConfirmDialog } from "../components/Dialog.jsx";
import { DateField, ErrorSummary, Field, SubmitButton, TextField } from "../components/Field.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../components/States.jsx";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthGrid(ym) {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const start = addDays(toISO(first), -lead);
  const cells = Math.ceil((lead + daysInMonth(y, m)) / 7) * 7;
  return { start, end: addDays(start, cells - 1), cells: Array.from({ length: cells }, (_, i) => addDays(start, i)) };
}

function TaskDialog({ open, task, onClose, onSave, crops, defaultDate }) {
  const [crop, setCrop] = useState("");
  const [activity, setActivity] = useState("");
  const [date, setDate] = useState("");
  const [dateErr, setDateErr] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [guard, setGuard] = useState(false);
  const summary = useRef(null);
  const base = useRef("");

  useEffect(() => {
    if (!open) return;
    const c = task?.crop || ""; const a = task?.activity || ""; const d = task?.date || defaultDate || "";
    setCrop(c); setActivity(a); setDate(d); setDateErr(null); setErrors({}); setFailure(null); setGuard(false);
    base.current = `${c}|${a}|${d}`;
  }, [open, task, defaultDate]);

  const dirty = base.current !== `${crop}|${activity}|${date}`;
  const close = () => { if (busy) return; if (dirty) setGuard(true); else onClose(); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!activity.trim()) next["t-activity"] = "Say what needs doing, for example “Weed the maize”.";
    if (dateErr) next["t-date"] = dateErr; else if (!date) next["t-date"] = "Choose the day for this task.";
    setErrors(next);
    if (Object.keys(next).length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setFailure(null);
    try { await onSave({ crop: crop.trim() || "Farm", activity: activity.trim(), date }); onClose(); }
    catch (err) { setFailure(err.message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Dialog open={open && !guard} onClose={close} busy={busy} title={task ? "Change task" : "Add a task"}
        footer={<><button type="button" className="btn" onClick={close} disabled={busy}>Cancel</button><SubmitButton busy={busy} form="task-form">{task ? "Save changes" : "Add task"}</SubmitButton></>}>
        <form id="task-form" className="form" onSubmit={submit} noValidate>
          <ErrorSummary errors={errors} innerRef={summary} />
          {failure && <div className="banner bad" role="alert">{failure} Your entries are kept.</div>}
          <TextField id="t-activity" label="What needs doing" value={activity} error={errors["t-activity"]} autoFocus
            onChange={(e) => { setActivity(e.target.value); setErrors((x) => ({ ...x, "t-activity": null })); }} />
          <Field label="Crop" optional id="t-crop">
            {(a) => (
              <select className="input" {...a} value={crop} onChange={(e) => setCrop(e.target.value)}>
                <option value="">Not about one crop</option>
                {crops.map((c) => <option key={c} value={c}>{c}</option>)}
                {crop && !crops.includes(crop) && <option value={crop}>{crop}</option>}
              </select>
            )}
          </Field>
          <DateField id="t-date" label="Day" value={date} max={null} withPresets error={errors["t-date"]}
            onChange={(iso, err) => { setDate(iso); setDateErr(err); setErrors((x) => ({ ...x, "t-date": null })); }} />
        </form>
      </Dialog>
      <ConfirmDialog open={guard} title="Discard your changes?" description="What you entered will not be saved." confirmLabel="Discard changes"
        danger onCancel={() => setGuard(false)} onConfirm={() => { setGuard(false); onClose(); }} />
    </>
  );
}

function TaskItem({ t, onToggle, onEdit, onDelete }) {
  const kind = activityKind(t.activity);
  const done = t.status === "completed";
  return (
    <li className="task">
      <label className="task-check">
        <input type="checkbox" checked={done} onChange={() => onToggle(t)} />
        <span className="sr-only">Mark done: {t.activity}</span>
      </label>
      <div className="grow">
        <div className={done ? "task-done" : ""}><strong>{t.activity}</strong></div>
        <div className="xs muted">{t.crop !== "Farm" && t.crop !== "Farm task" ? `${t.crop}. ` : ""}{t.reason}</div>
      </div>
      <span className={`tag ${kind}`}>{KIND_LABEL[kind]}</span>
      <button type="button" className="btn small quiet" onClick={() => onEdit(t)} aria-label={`Change ${t.activity}`}><Icon name="edit" size={16} /></button>
      <button type="button" className="btn small quiet danger" onClick={() => onDelete(t)} aria-label={`Delete ${t.activity}`}><Icon name="trash" size={16} /></button>
    </li>
  );
}

export default function CalendarPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { plantings } = usePlantings();
  const [ym, setYm] = useState(today().slice(0, 7));
  const [selected, setSelected] = useState(today());
  const [dialog, setDialog] = useState({ open: false, task: null });
  const grid = useMemo(() => monthGrid(ym), [ym]);

  const q = useQuery(`cal:${user.id}:${ym}`, () => api.get(`/calendar/tasks?start=${grid.start}&end=${grid.end}`), { staleMs: 15000 });
  const tasks = q.data?.tasks;
  const dated = (tasks || []).filter((t) => t.date);
  const undated = (tasks || []).filter((t) => !t.date);
  const byDay = useMemo(() => {
    const m = {};
    dated.forEach((t) => { (m[t.date] ||= []).push(t); });
    return m;
  }, [tasks]); // eslint-disable-line
  const crops = [...new Set((plantings || []).filter((p) => p.status === "growing").map((p) => p.crop))];

  const shift = (n) => {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(y, m - 1 + n, 1);
    setYm(toISO(d).slice(0, 7));
  };

  const save = async (v) => {
    if (dialog.task) {
      await api.patch(`/calendar/tasks/${dialog.task.id}`, { crop: v.crop, activity: v.activity, date: v.date });
      toast("Task updated.");
    } else {
      const r = await api.post("/calendar/tasks", { crop: v.crop, activity: v.activity, timing: v.date, reason: "Added by me" });
      toast(r.created ? `Task added for ${formatShort(v.date)}.` : "That task is already in your calendar.");
    }
    q.refetch();
    if (v.date) { setSelected(v.date); setYm(v.date.slice(0, 7)); }
  };

  const toggle = async (t) => {
    const next = t.status === "completed" ? "planned" : "completed";
    q.mutate((d) => ({ tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, status: next } : x)) }));
    try { await api.patch(`/calendar/tasks/${t.id}`, { status: next }); }
    catch (e) { q.refetch(); toast(`Could not update the task. ${e.message}`, { tone: "bad" }); }
  };

  const remove = (t) => {
    let undone = false;
    q.mutate((d) => ({ tasks: d.tasks.filter((x) => x.id !== t.id) }));
    toast(`“${t.activity}” deleted.`, {
      action: { label: "Undo", onClick: () => { undone = true; q.mutate((d) => ({ tasks: [...d.tasks, t] })); } },
      onClose: async () => {
        if (undone) return;
        try { await api.del(`/calendar/tasks/${t.id}`); }
        catch (e) { toast(`Could not delete the task. ${e.message}`, { tone: "bad" }); q.refetch(); }
      },
    });
  };

  // Upcoming list (used on narrow screens instead of the grid)
  const upcoming = [...dated].filter((t) => t.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
  const dayTasks = byDay[selected] || [];
  const actions = { onToggle: toggle, onEdit: (t) => setDialog({ open: true, task: t }), onDelete: remove };

  return (
    <div>
      <header className="page-head">
        <div><h1>Calendar</h1><p className="muted">Farm jobs by day. Add plans from the crop advisor, or your own tasks.</p></div>
        <button type="button" className="btn primary" onClick={() => setDialog({ open: true, task: null })}><Icon name="plus" size={18} />Add a task</button>
      </header>

      {q.loading && <Loading label="Loading calendar"><Skel h={360} /></Loading>}
      {q.error && !tasks && <section className="box"><ErrorState title="Could not load your calendar" error={q.error} onRetry={q.refetch} /></section>}

      {tasks && (
        <div className="cal-layout">
          <section className="box cal-grid-box" aria-labelledby="cal-month">
            <div className="row between" style={{ marginBottom: 12 }}>
              <h2 id="cal-month" aria-live="polite">{monthName(ym)}</h2>
              <div className="row" style={{ gap: 6 }}>
                <button type="button" className="btn small" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="chevL" size={16} /></button>
                <button type="button" className="btn small" onClick={() => { setYm(today().slice(0, 7)); setSelected(today()); }}>Today</button>
                <button type="button" className="btn small" onClick={() => shift(1)} aria-label="Next month"><Icon name="chevR" size={16} /></button>
              </div>
            </div>
            <div className="cal-dow" aria-hidden="true">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
            <div className="cal-cells">
              {grid.cells.map((iso) => {
                const items = byDay[iso] || [];
                const inMonth = iso.startsWith(ym);
                return (
                  <button key={iso} type="button" className={`cal-cell ${inMonth ? "" : "out"} ${iso === today() ? "now" : ""} ${iso === selected ? "sel" : ""}`}
                    aria-pressed={iso === selected}
                    aria-label={`${formatLong(iso)}${items.length ? `, ${items.length} ${items.length === 1 ? "task" : "tasks"}` : ", no tasks"}`}
                    onClick={() => setSelected(iso)}>
                    <span className="cal-n">{Number(iso.slice(8))}</span>
                    {items.slice(0, 2).map((t) => <span key={t.id} className={`cal-chip ${activityKind(t.activity)} ${t.status === "completed" ? "done" : ""}`}>{t.activity}</span>)}
                    {items.length > 2 && <span className="xs">+{items.length - 2} more</span>}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="box" aria-labelledby="day-h">
            <h2 id="day-h" style={{ marginBottom: 12 }}>{formatLong(selected)}</h2>
            {dayTasks.length === 0 ? (
              <EmptyState icon="calendar" title="Nothing planned" action={<button type="button" className="btn small" onClick={() => setDialog({ open: true, task: null })}><Icon name="plus" size={16} />Add a task</button>}>No tasks on this day.</EmptyState>
            ) : <ul className="tasks">{dayTasks.map((t) => <TaskItem key={t.id} t={t} {...actions} />)}</ul>}
          </section>

          <section className="box cal-upcoming" aria-labelledby="up-h">
            <h2 id="up-h" style={{ marginBottom: 12 }}>Coming up</h2>
            {upcoming.length === 0 ? <p className="small muted">No tasks from today onward in this month view.</p> : (
              <ul className="tasks">{upcoming.slice(0, 12).map((t) => (
                <li key={t.id} className="upcoming-item"><span className="xs muted num">{formatShort(t.date)}</span><TaskList t={t} actions={actions} /></li>
              ))}</ul>
            )}
          </section>

          {undated.length > 0 && (
            <section className="box" aria-labelledby="und-h" style={{ gridColumn: "1 / -1" }}>
              <h2 id="und-h" style={{ marginBottom: 4 }}>Not scheduled</h2>
              <p className="small muted" style={{ marginBottom: 12 }}>These tasks have no day yet. Open one to choose a day.</p>
              <ul className="tasks">{undated.map((t) => <TaskItem key={t.id} t={t} {...actions} />)}</ul>
            </section>
          )}
        </div>
      )}

      <TaskDialog open={dialog.open} task={dialog.task} crops={crops} defaultDate={selected}
        onSave={save} onClose={() => setDialog({ open: false, task: null })} />
    </div>
  );
}

function TaskList({ t, actions }) { return <ul className="tasks grow"><TaskItem t={t} {...actions} /></ul>; }
