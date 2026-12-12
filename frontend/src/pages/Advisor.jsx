import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useQuery } from "../lib/cache.js";
import { usePlantings } from "../lib/plantings.js";
import { addPlan } from "../lib/calendar.js";
import { addDays, diffDays, formatMed, formatShort, monthName, today } from "../lib/dates.js";
import { CATEGORY_LABEL } from "../lib/crops.js";
import { useToast } from "../lib/toast.jsx";
import { Icon } from "../lib/icons.jsx";
import { OutlookChart } from "../components/Charts.jsx";
import { Tabs, TabPanel } from "../components/Tabs.jsx";
import { CropDialog } from "../components/CropDialog.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../components/States.jsx";

const TABS = [
  { id: "now", label: "Plant now" },
  { id: "fast", label: "Fast growing" },
  { id: "beside", label: "Beside my crops" },
  { id: "months", label: "Next months" },
  { id: "after", label: "After harvest" },
];

function CropCard({ c, plantOn, tip, tipsState, note, extra, onAdded }) {
  const { add } = usePlantings();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [saved, setSaved] = useState({ cal: false, crop: false });

  const harvestOn = c.harvest || addDays(plantOn, c.days);

  const toCalendar = async () => {
    setBusy("cal");
    try {
      const reason = (tip || c.why?.[0] || "Suggested by the crop advisor").slice(0, 480);
      const res = await addPlan({ crop: c.name, plantOn, harvestOn: harvestOn && c.days < 300 ? harvestOn : null, reason });
      setSaved((s) => ({ ...s, cal: true }));
      toast(res.already ? `${c.name} is already in your calendar.` : `Added planting on ${formatShort(plantOn)} and harvest on ${formatShort(harvestOn)}.`, {
        action: res.ids.length ? { label: "Undo", onClick: () => Promise.all(res.ids.map((id) => api.del(`/calendar/tasks/${id}`))).then(() => setSaved((s) => ({ ...s, cal: false }))).catch(() => toast("Could not undo. Remove it from the calendar.", { tone: "bad" })) } : undefined,
      });
    } catch (e) { toast(`Could not add to your calendar. ${e.message}`, { tone: "bad" }); }
    finally { setBusy(null); }
  };

  const toCrops = async () => {
    setBusy("crop");
    try {
      await add({ crop: c.name, planting_date: today() });
      setSaved((s) => ({ ...s, crop: true }));
      toast(`${c.name} added to your crops, planted today.`);
      onAdded?.();
    } catch (e) { toast(`Could not add ${c.name}. ${e.message}`, { tone: "bad" }); }
    finally { setBusy(null); }
  };

  return (
    <article className="box rec" id={c.id}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <h3 className="rec-name">{c.name}</h3>
          <p className="xs muted">{CATEGORY_LABEL[c.cat] || c.cat}. Ready in about {c.days} days, around {formatMed(harvestOn)}</p>
        </div>
        <div className="fit" role="img" aria-label={`Fit ${c.score} out of 100`}>
          <strong className="num">{c.score}</strong><span className="xs">fit</span>
        </div>
      </div>
      {c.fast && <span className="tag plant" style={{ marginTop: 8 }}>Quick crop</span>}
      {note && <p className="small" style={{ marginTop: 10 }}>{note}</p>}
      {extra}
      {c.why?.length > 0 && <ul className="why">{c.why.map((w) => <li key={w}>{w}</li>)}</ul>}
      <div className="tip" aria-live="polite">
        {tip ? <><Icon name="advisor" size={16} /><span>{tip}</span></>
          : tipsState === "loading" ? <Skel h={14} w="80%" />
          : tipsState === "error" ? <span className="xs muted">AI tip unavailable right now.</span> : null}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button type="button" className="btn small" onClick={toCalendar} aria-busy={busy === "cal" || undefined} disabled={saved.cal}>
          {busy === "cal" ? <span className="spin" aria-hidden="true" /> : <Icon name={saved.cal ? "check" : "calendar"} size={16} />}
          {saved.cal ? "In calendar" : `Add plan to calendar`}
        </button>
        <button type="button" className="btn small" onClick={toCrops} aria-busy={busy === "crop" || undefined} disabled={saved.crop}>
          {busy === "crop" ? <span className="spin" aria-hidden="true" /> : <Icon name={saved.crop ? "check" : "seed"} size={16} />}
          {saved.crop ? "In my crops" : "I planted this today"}
        </button>
      </div>
    </article>
  );
}

export default function Advisor() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "now";
  const [showTable, setShowTable] = useState(false);
  const [editing, setEditing] = useState(null);
  const { update } = usePlantings();
  const toast = useToast();

  const plan = useQuery(`advisor-plan:${user.id}`, () => api.get("/advisor/plan"), { staleMs: 120000 });
  const p = plan.data;
  // AI tips load after the plan is on screen, so the page is never waiting for the AI.
  const notes = useQuery(`advisor-notes:${user.id}:${p?.date}:${(p?.plantings || []).map((x) => `${x.crop}${x.planting_date}${x.status}`).join()}`,
    () => api.get("/advisor/notes", { timeout: 45000 }), { staleMs: 6 * 3600000, enabled: Boolean(p && p.ai) });
  const tipsState = !p?.ai ? "off" : notes.data ? "ready" : notes.error ? "error" : "loading";
  const tips = notes.data?.tips || {};

  useEffect(() => {
    if (p && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "center" });
  }, [p, tab]);

  const growing = useMemo(() => (p?.plantings || []).filter((x) => x.status === "growing"), [p]);
  const counts = { now: p?.plant_now.length, fast: p?.fast.length, beside: p?.alongside.length, months: undefined, after: p?.after.length };

  return (
    <div>
      <header className="page-head">
        <div>
          <h1>Crop advisor</h1>
          <p className="muted">What to plant now, beside what you already grow, and in the months ahead.</p>
        </div>
        <button type="button" className="btn small" onClick={() => { plan.refetch(); notes.refetch(); }} aria-busy={plan.refreshing || undefined}>
          <Icon name="refresh" size={16} />Refresh
        </button>
      </header>

      {plan.loading && <Loading label="Loading recommendations"><Skel h={90} /><Skel h={220} style={{ marginTop: 16 }} /></Loading>}
      {plan.error && !p && <section className="box"><ErrorState title="Could not load recommendations" error={plan.error} onRetry={plan.refetch} /></section>}

      {p && (
        <>
          <section className="box headline" aria-labelledby="sum-h">
            <div className="stripes soft" />
            <div className="hero-body">
              <h2 id="sum-h">This season in short</h2>
              <div aria-live="polite" style={{ marginTop: 10, minHeight: 28 }}>
                {notes.data?.headline ? <p className="headline-text">{notes.data.headline}</p>
                  : tipsState === "loading" ? <><Skel h={18} w="85%" /><Skel h={18} w="55%" style={{ marginTop: 8 }} /></>
                  : <p className="headline-text">
                      {p.outlook[0].w === "wet" ? "It is a wet month, good for crops that need steady rain." : p.outlook[0].w === "dry" ? "It is a dry month. Choose crops that cope with short dry spells." : "Rain is mixed this month. Plant where you can water in a dry week."}
                    </p>}
              </div>
              {tipsState === "error" && (
                <p className="xs muted" style={{ marginTop: 8 }}>AI tips could not load ({notes.error?.message}) <button type="button" className="btn quiet small" onClick={notes.refetch}>Try again</button></p>
              )}
              {!p.forecast_ready && <p className="xs warn-text" style={{ marginTop: 8 }}>The weather forecast is still starting up, so scores use usual rain for now.</p>}
            </div>
          </section>

          <div style={{ height: 24 }} />
          <Tabs label="Advice type" value={tab} idPrefix="adv"
            onChange={(id) => setParams(id === "now" ? {} : { tab: id }, { replace: true })}
            tabs={TABS.map((t) => ({ ...t, count: counts[t.id] }))} />

          <TabPanel value={tab} idPrefix="adv">
            {tab === "now" && (
              p.plant_now.length === 0 ? (
                <section className="box"><EmptyState icon="seed" title="Nothing scores well to plant this week">Rain and temperature do not suit most crops right now. See the next months for a better start date.</EmptyState></section>
              ) : (
                <div className="grid two">
                  {p.plant_now.map((c) => <CropCard key={c.id} c={c} plantOn={p.date} tip={tips[c.id]} tipsState={tipsState} />)}
                </div>
              )
            )}

            {tab === "fast" && (
              <>
                <p className="small muted" style={{ marginBottom: 16 }}>Crops ready in 75 days or less, ranked by fit. Good for quick income, filling a gap between seasons, or recovering from a late start.</p>
                {p.fast.length === 0 ? (
                  <section className="box"><EmptyState icon="clock" title="No quick crop fits right now">Try again next week, or look at the next months.</EmptyState></section>
                ) : (
                  <div className="grid two">{p.fast.map((c) => <CropCard key={c.id} c={c} plantOn={p.date} tip={tips[c.id]} tipsState={tipsState} />)}</div>
                )}
              </>
            )}

            {tab === "beside" && (
              growing.length === 0 ? (
                <section className="box"><EmptyState icon="seed" title="Add a crop to see companions" action={<Link className="btn primary" to="/crops?add=1"><Icon name="plus" size={18} />Add a crop</Link>}>Companion advice depends on what is already in the ground and how old it is.</EmptyState></section>
              ) : (
                <div className="stack">
                  {p.alongside.map((e) => (
                    <section key={e.planting} className="box" aria-labelledby={`b-${e.planting}`}>
                      <div className="box-title">
                        <div>
                          <h2 id={`b-${e.planting}`}>Beside your {e.with}</h2>
                          {e.age !== null && <p>Planted {formatMed(e.planted)}, now day {e.age}.</p>}
                        </div>
                      </div>
                      {e.unknown && <p className="small">There is no companion data for “{e.with}” yet. <Link to="/ask">Ask the assistant</Link> about it.</p>}
                      {e.needs_date && (
                        <div className="banner warn">
                          <span className="grow">Companion timing depends on the planting date, and none is saved for {e.with}.</span>
                          <button type="button" className="btn small" onClick={() => setEditing(growing.find((g) => g.id === e.planting))}>Add planting date</button>
                        </div>
                      )}
                      {!e.unknown && !e.needs_date && e.picks.length === 0 && (
                        <p className="small muted">{e.age !== null && e.age > 40 ? `Your ${e.with} is past the stage where a companion can go in.` : "No companion fits right now."} Check “After harvest” for what comes next.</p>
                      )}
                      {e.picks.length > 0 && (
                        <div className="grid two">
                          {e.picks.map((c) => (
                            <CropCard key={c.id} c={c} plantOn={p.date} tip={tips[c.id]} tipsState={tipsState} note={c.note}
                              extra={c.until ? <p className="small" style={{ marginTop: 6 }}><strong>Plant by {formatMed(c.until)}</strong> ({diffDays(c.until, p.date)} days left)</p> : null} />
                          ))}
                        </div>
                      )}
                      {e.avoid.length > 0 && <p className="small" style={{ marginTop: 14 }}><strong>Keep away from {e.with}:</strong> {e.avoid.join(", ")}.</p>}
                    </section>
                  ))}
                </div>
              )
            )}

            {tab === "months" && (
              <div className="stack">
                <section className="box" aria-labelledby="out-h">
                  <div className="box-title">
                    <div><h2 id="out-h">How much rain to expect each month</h2><p>Months after this week use the average of Kisii records from 2015 to 2025. They show the usual pattern, not a day-by-day forecast.</p></div>
                    <button type="button" className="btn small" aria-pressed={showTable} onClick={() => setShowTable(!showTable)}>{showTable ? "Show chart" : "Show as table"}</button>
                  </div>
                  {!showTable ? <OutlookChart months={p.outlook} /> : (
                    <div className="tbl-wrap"><table className="tbl">
                      <caption className="sr-only">Expected rain and temperature by month</caption>
                      <thead><tr><th scope="col">Month</th><th scope="col" className="r">Rain mm</th><th scope="col" className="r">Average °C</th><th scope="col" className="r">Low °C</th><th scope="col" className="r">High °C</th><th scope="col">Pattern</th></tr></thead>
                      <tbody>{p.outlook.map((m) => <tr key={m.m}><th scope="row">{monthName(m.m)}</th><td className="r num">{m.rain}</td><td className="r num">{m.t}</td><td className="r num">{m.lo}</td><td className="r num">{m.hi}</td><td>{{ wet: "Wet", mixed: "Mixed", dry: "Dry" }[m.w]}</td></tr>)}</tbody>
                    </table></div>
                  )}
                </section>
                <section className="box" aria-labelledby="cal-h">
                  <div className="box-title"><div><h2 id="cal-h">Best crops to start in each month</h2><p>Fit score for planting at the start of the month.</p></div></div>
                  <ol className="months">
                    {p.calendar.map((m) => (
                      <li key={m.m}>
                        <h3>{monthName(m.m)}</h3>
                        {m.top.length === 0 ? <p className="small muted">No crop scores well. Wait for the rains.</p> : (
                          <ul className="chips">{m.top.map((c) => <li key={c.id} className="tag">{c.name} <strong className="num">{c.score}</strong></li>)}</ul>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            )}

            {tab === "after" && (
              p.after.length === 0 ? (
                <section className="box"><EmptyState icon="leaf" title="No harvest is due in the next 5 months">When a crop with a planting date nears harvest, the best follow-on crops show here. Rotating crop families protects the soil.</EmptyState></section>
              ) : (
                <div className="stack">
                  {p.after.map((a) => (
                    <section key={a.from + a.ready} className="box">
                      <div className="box-title"><div><h2>After {a.from}</h2><p>Ready around {formatMed(a.ready)} {a.days_left > 0 ? `(in ${a.days_left} days)` : "(now)"}.</p></div></div>
                      {a.picks.length === 0 ? <p className="small muted">No crop scores well for that start date yet. Check again closer to harvest.</p> : (
                        <ul className="chips">{a.picks.map((c) => <li key={c.id} className="tag plant">{c.name} <strong className="num">fit {c.score}</strong>, {c.days} days</li>)}</ul>
                      )}
                    </section>
                  ))}
                </div>
              )
            )}
          </TabPanel>

          <details className="how">
            <summary>How these suggestions are chosen</summary>
            <p className="small">{p.basis}. Each crop is scored from how well the expected temperature and rain match what it needs, how evenly rain is spread through its growing period, and how wet the first three weeks are. Scores are for planning. They do not replace advice from your local agricultural officer or what you see in your soil.</p>
          </details>
        </>
      )}

      <CropDialog open={Boolean(editing)} planting={editing}
        onSave={async (v) => { await update(editing.id, { planting_date: v.planting_date || null }); toast(`${editing.crop} updated.`); plan.refetch(); }}
        onClose={() => setEditing(null)} />
    </div>
  );
}
