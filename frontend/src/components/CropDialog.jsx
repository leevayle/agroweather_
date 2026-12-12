import { useEffect, useRef, useState } from "react";
import { Dialog, ConfirmDialog } from "./Dialog.jsx";
import { CropPicker } from "./CropPicker.jsx";
import { DateField, ErrorSummary, SubmitButton } from "./Field.jsx";
import { useCropCatalog } from "../lib/crops.js";

/** Add a crop, or change the date of one that is already saved. */
export function CropDialog({ open, planting, onClose, onSave, existing = [] }) {
  const catalog = useCropCatalog();
  const editing = Boolean(planting);
  const [crop, setCrop] = useState("");
  const [date, setDate] = useState("");
  const [dateError, setDateError] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [guard, setGuard] = useState(false);
  const summary = useRef(null);
  const start = useRef({ crop: "", date: "" });

  useEffect(() => {
    if (!open) return;
    const c = planting?.crop || "";
    const d = planting?.planting_date || "";
    setCrop(c); setDate(d); setDateError(null); setErrors({}); setServerError(null); setGuard(false);
    start.current = { crop: c, date: d };
  }, [open, planting]);

  const dirty = crop !== start.current.crop || date !== start.current.date;
  const tryClose = () => { if (busy) return; if (dirty) setGuard(true); else onClose(); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!crop) next["crop-search"] = "Choose a crop, or type your own name and use it.";
    if (dateError) next["planting-date"] = dateError;
    setErrors(next);
    if (Object.keys(next).length) { setTimeout(() => summary.current?.focus(), 0); return; }
    setBusy(true); setServerError(null);
    try { await onSave({ crop, planting_date: date }); onClose(); }
    catch (err) { setServerError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Dialog
        open={open && !guard} onClose={tryClose} busy={busy}
        title={editing ? `Change ${planting.crop}` : "Add a crop"}
        description="The planting date lets the advisor suggest what to plant beside it and when to harvest."
        footer={
          <>
            <button type="button" className="btn" onClick={tryClose} disabled={busy}>Cancel</button>
            <SubmitButton busy={busy} form="crop-form" busyText="Saving">{editing ? "Save changes" : "Add crop"}</SubmitButton>
          </>
        }
      >
        <form id="crop-form" className="form" onSubmit={submit} noValidate>
          <ErrorSummary errors={errors} innerRef={summary} />
          {serverError && <div className="banner bad" role="alert">{serverError} Your entries are kept. Try again.</div>}
          {editing ? (
            <p className="small"><strong>{planting.crop}</strong></p>
          ) : (
            <CropPicker catalog={catalog} value={crop} onChange={(v) => { setCrop(v); setErrors((x) => ({ ...x, "crop-search": null })); }}
              error={errors["crop-search"]} exclude={[]} />
          )}
          <DateField id="planting-date" label="Planting date (optional)" value={date} error={errors["planting-date"]}
            onChange={(iso, err) => { setDate(iso); setDateError(err); setErrors((x) => ({ ...x, "planting-date": null })); }} />
        </form>
      </Dialog>
      <ConfirmDialog
        open={guard} title="Discard your changes?" description="What you entered will not be saved."
        confirmLabel="Discard changes" cancelLabel="Keep editing" danger
        onCancel={() => setGuard(false)} onConfirm={() => { setGuard(false); onClose(); }}
      />
    </>
  );
}
