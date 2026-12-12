import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

let nextId = 1;

function Toast({ item, onClose }) {
  const timer = useRef(null);
  const left = useRef(item.duration);
  const started = useRef(0);

  const start = () => {
    if (!item.duration) return;
    started.current = Date.now();
    timer.current = setTimeout(() => onClose(item.id, "timeout"), left.current);
  };
  const pause = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    left.current -= Date.now() - started.current;
  };

  useEffect(() => { start(); return () => clearTimeout(timer.current); }, []); // eslint-disable-line

  return (
    <div
      className={`toast ${item.tone === "bad" ? "bad" : ""}`}
      onMouseEnter={pause}
      onMouseLeave={() => { if (!timer.current && item.duration) start(); }}
      onFocus={pause}
      onBlur={() => { if (!timer.current && item.duration) start(); }}
    >
      <span>{item.text}</span>
      <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
        {item.action && (
          <button type="button" onClick={() => { item.action.onClick(); onClose(item.id, "action"); }}>
            {item.action.label}
          </button>
        )}
        <button type="button" className="x" aria-label="Dismiss message" onClick={() => onClose(item.id, "dismiss")}>
          ×
        </button>
      </span>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const close = useCallback((id, reason) => {
    setItems((list) => {
      const found = list.find((t) => t.id === id);
      if (found && found.onClose) found.onClose(reason);
      return list.filter((t) => t.id !== id);
    });
  }, []);

  const toast = useCallback((text, opts = {}) => {
    const id = nextId++;
    const tone = opts.tone || "ok";
    // Messages stay at least 10 seconds; errors stay until dismissed.
    const duration = tone === "bad" ? 0 : opts.duration ?? 10000;
    setItems((list) => [...list.slice(-2), { id, text, tone, duration, action: opts.action, onClose: opts.onClose }]);
    return id;
  }, []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {/* The live region exists before any text is added to it */}
      <div className="toasts" role="status" aria-live="polite" aria-atomic="false">
        {items.map((item) => <Toast key={item.id} item={item} onClose={close} />)}
      </div>
    </ToastContext.Provider>
  );
}
