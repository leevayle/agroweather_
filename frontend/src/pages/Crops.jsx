import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { usePlantings } from "../lib/plantings.js";
import { growthInfo, useCropCatalog } from "../lib/crops.js";
import { addDays, formatMed, formatShort } from "../lib/dates.js";
import { useToast } from "../lib/toast.jsx";
import { Icon } from "../lib/icons.jsx";
import { Tabs, TabPanel } from "../components/Tabs.jsx";
import { CropDialog } from "../components/CropDialog.jsx";
import { EmptyState, ErrorState, Loading, Skel } from "../components/States.jsx";

function Row({ p, catalog, onEdit, onRemove, onStatus }) {
  const g = growthInfo(p, catalog);
  const harvestOn = p.planting_date && g.crop && !g.crop.perennial ? addDays(p.planting_date, g.crop.days) : null;
  return (
    <tr>
      <th scope="row" style={{ fontWeight: 600 }}>
        {p.crop}
        <div className="xs muted col-show">{p.planting_date ? `Planted ${formatShort(p.planting_date)}` : "No planting date"}</div>
      </th>
      <td className="col-hide num">{p.planting_date ? <>{formatMed(p.planting_date)}<div className="xs muted">{g.age} {g.age === 1 ? "day" : "days"} ago</div></> : <span className="muted">Not set</span>}</td>
      <td>
        <span className={`tag ${g.tone === "ok" ? "ok" : g.tone === "warn" ? "warn" : ""}`}>{g.stage}</span>
        {g.progress != null && p.status === "growing" && (
          <div className="meter" role="img" aria-label={`${Math.round(g.progress * 100)} percent of the way to harvest`}><span style={{ width: `${Math.round(g.progress * 100)}%` }} /></div>
        )}
      </td>
      <td className="col-hide num">{harvestOn ? formatMed(harvestOn) : <span className="muted">{g.crop?.perennial ? "Picked over years" : "Needs a date"}</span>}</td>
      <td className="r">
        <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
          <button type="button" className="btn small" onClick={() => onEdit(p)} aria-label={`Change ${p.crop}`}><Icon name="edit" size={16} />Change</button>
          <button type="button" className="btn small" onClick={() => onStatus(p)} aria-label={`${p.status === "growing" ? "Mark harvested" : "Mark growing again"}: ${p.crop}`}>
            <Icon name="check" size={16} />{p.status === "growing" ? "Harvested" : "Growing again"}
          </button>
          <button type="button" className="btn small quiet danger" onClick={() => onRemove(p)} aria-label={`Remove ${p.crop}`}><Icon name="trash" size={16} /></button>
        </div>
      </td>
    </tr>
  );
}

export default function Crops() {
  const { plantings, loading, error, refetch, add, update, remove } = usePlantings();
  const catalog = useCropCatalog();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "harvested" ? "harvested" : "growing";
  const [dialog, setDialog] = useState({ open: false, planting: null });

  useEffect(() => {
    if (params.get("add") === "1") {
      setDialog({ open: true, planting: null });
      const next = new URLSearchParams(params); next.delete("add"); setParams(next, { replace: true });
    }
  }, []); // eslint-disable-line

  const growing = (plantings || []).filter((p) => p.status === "growing");
  const done = (plantings || []).filter((p) => p.status === "harvested");
  const list = tab === "growing" ? growing : done;

  const save = async (values) => {
    if (dialog.planting) {
      await update(dialog.planting.id, { planting_date: values.planting_date || null });
      toast(`${dialog.planting.crop} updated.`);
    } else {
      const res = await add(values);
      toast(res.created ? `${values.crop} added to your crops.` : `${values.crop} is already in your crops with that date.`);
    }
  };

  const toggleStatus = async (p) => {
    const next = p.status === "growing" ? "harvested" : "growing";
    try {
      await update(p.id, { status: next });
      toast(next === "harvested" ? `${p.crop} marked as harvested.` : `${p.crop} is growing again.`, {
        action: { label: "Undo", onClick: () => update(p.id, { status: p.status }).catch(() => {}) },
      });
    } catch (e) { toast(`Could not update ${p.crop}. ${e.message}`, { tone: "bad" }); }
  };

  return (
    <div>
      <header className="page-head">
        <div>
          <h1>My crops</h1>
          <p className="muted">Planting dates tell the advisor how old each crop is, so it can suggest companions and harvest times.</p>
        </div>
        <button type="button" className="btn primary" onClick={() => setDialog({ open: true, planting: null })}><Icon name="plus" size={18} />Add a crop</button>
      </header>

      <Tabs label="Crop status" value={tab} idPrefix="crops"
        onChange={(id) => setParams(id === "growing" ? {} : { tab: id }, { replace: true })}
        tabs={[{ id: "growing", label: "Growing", count: plantings ? growing.length : undefined }, { id: "harvested", label: "Harvested", count: plantings ? done.length : undefined }]} />

      <TabPanel value={tab} idPrefix="crops">
        <section className="box">
          {loading && <Loading label="Loading your crops"><Skel h={22} w="30%" /><Skel h={52} style={{ marginTop: 14 }} /><Skel h={52} style={{ marginTop: 10 }} /></Loading>}
          {error && !plantings && <ErrorState title="Could not load your crops" error={error} onRetry={refetch} />}
          {plantings && list.length === 0 && (
            tab === "growing" ? (
              <EmptyState icon="seed" title="No crops yet" action={<button type="button" className="btn primary" onClick={() => setDialog({ open: true, planting: null })}><Icon name="plus" size={18} />Add a crop</button>}>
                Add what you have planted. A date is optional, but it unlocks companion and harvest advice.
              </EmptyState>
            ) : <EmptyState icon="check" title="Nothing harvested yet">Crops you mark as harvested will be listed here.</EmptyState>
          )}
          {plantings && list.length > 0 && (
            <>
              <div className="tbl-wrap">
                <table className="tbl">
                  <caption className="sr-only">{tab === "growing" ? "Crops you are growing" : "Harvested crops"}</caption>
                  <thead><tr><th scope="col">Crop</th><th scope="col" className="col-hide">Planted</th><th scope="col">Stage</th><th scope="col" className="col-hide">Expected harvest</th><th scope="col" className="r"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>{list.map((p) => <Row key={p.id} p={p} catalog={catalog} onEdit={(x) => setDialog({ open: true, planting: x })} onRemove={remove} onStatus={toggleStatus} />)}</tbody>
                </table>
              </div>
              <p className="xs muted" style={{ marginTop: 12 }} aria-live="polite">Showing {list.length} of {plantings.length} saved {plantings.length === 1 ? "crop" : "crops"}.</p>
            </>
          )}
        </section>
      </TabPanel>

      <CropDialog open={dialog.open} planting={dialog.planting} onSave={save} onClose={() => setDialog({ open: false, planting: null })} />
    </div>
  );
}
