import { Icon } from "../lib/icons.jsx";

/** "26 to 50 of 132" with previous and next. The count is read out when it changes. */
export function Pager({ page, pages, total, size, onPage, noun = "items" }) {
  if (!total) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  return (
    <div className="row between pager">
      <p className="xs muted" role="status" aria-live="polite">{from} to {to} of {total} {noun}</p>
      {pages > 1 && (
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn small" disabled={page <= 1} onClick={() => onPage(page - 1)}><Icon name="chevL" size={16} />Previous</button>
          <span className="xs muted">Page {page} of {pages}</span>
          <button type="button" className="btn small" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<Icon name="chevR" size={16} /></button>
        </div>
      )}
    </div>
  );
}
