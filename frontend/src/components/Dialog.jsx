import { useEffect, useId, useRef } from "react";

/**
 * Modal dialog on the native <dialog> element: focus is trapped, the page
 * behind is inert, Escape closes, and focus returns to the trigger.
 * A click outside never closes it, so typed input is not lost.
 */
export function Dialog({ open, onClose, title, description, children, footer, busy = false, labelledBy }) {
  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby={labelledBy || titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onClose={() => { if (open && !busy) onClose(); }}
    >
      {open && (
        <>
          <div className="dlg-head">
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descId} className="muted small" style={{ marginTop: 6 }}>{description}</p>}
          </div>
          <div className="dlg-body">{children}</div>
          {footer && <div className="dlg-foot">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

/** Confirmation: the safe action is first in focus; buttons name the action. */
export function ConfirmDialog({ open, title, description, confirmLabel, cancelLabel = "Keep editing", onConfirm, onCancel, danger }) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      footer={
        <>
          <button type="button" className="btn" autoFocus onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={`btn ${danger ? "danger solid" : "primary"}`} onClick={onConfirm}>{confirmLabel}</button>
        </>
      }
    />
  );
}
