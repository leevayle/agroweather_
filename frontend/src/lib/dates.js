// Dates are plain "YYYY-MM-DD" strings in local time. No time zones involved.

const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const pad = (n) => String(n).padStart(2, "0");

export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
export const today = () => toISO(new Date());
export const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
export const diffDays = (a, b) => Math.round((fromISO(a) - fromISO(b)) / 86400000);
export const daysInMonth = (y, m) => new Date(y, m, 0).getDate();

const fmt = (opts) => new Intl.DateTimeFormat("en-GB", opts);
const F = {
  short: fmt({ day: "numeric", month: "short" }),
  weekday: fmt({ weekday: "short" }),
  long: fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  med: fmt({ day: "numeric", month: "short", year: "numeric" }),
  month: fmt({ month: "long", year: "numeric" }),
  monthShort: fmt({ month: "short" }),
};

export const formatShort = (iso) => (iso ? F.short.format(fromISO(iso)) : "");
export const formatMed = (iso) => (iso ? F.med.format(fromISO(iso)) : "");
export const formatLong = (iso) => (iso ? F.long.format(fromISO(iso)) : "");
export const weekday = (iso) => F.weekday.format(fromISO(iso));
export const monthName = (iso) => F.month.format(fromISO(iso.length === 7 ? `${iso}-01` : iso));
export const monthShort = (iso) => F.monthShort.format(fromISO(iso.length === 7 ? `${iso}-01` : iso));

export const DATE_FORMAT_HELP = "Day, month, year. For example 25/11/2026 or 25 Nov 2026";

/**
 * Parse what a person types. Accepts 25/11/2026, 25-11-26, 25.11.2026,
 * 25 Nov 2026, 25 november. Returns { iso } or { error, suggestion }.
 */
export function parseDate(input, { now = today() } = {}) {
  const text = String(input || "").trim().toLowerCase();
  if (!text) return { empty: true };

  const nowYear = Number(now.slice(0, 4));
  let d; let m; let y;

  let hit = text.match(/^(\d{1,2})[\s./-]+(\d{1,2})[\s./-]+(\d{2}|\d{4})$/);
  if (hit) { d = +hit[1]; m = +hit[2]; y = +hit[3]; }
  if (!hit) {
    hit = text.match(/^(\d{1,2})[\s./-]*([a-z]{3,9})[\s./,-]*(\d{2}|\d{4})?$/);
    if (hit) {
      const idx = MONTHS.indexOf(hit[2].slice(0, 3));
      if (idx === -1) return { error: "Month not recognised. Try 25/11/2026 or 25 Nov 2026." };
      d = +hit[1]; m = idx + 1; y = hit[3] ? +hit[3] : nowYear;
    }
  }
  if (!hit) {
    hit = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (hit) { y = +hit[1]; m = +hit[2]; d = +hit[3]; }
  }
  if (!hit) return { error: "Enter the date as day, month, year. For example 25/11/2026." };

  if (y < 100) y += 2000;
  if (m < 1 || m > 12) return { error: `There is no month ${m}. Use a month from 1 to 12.` };
  const last = daysInMonth(y, m);
  if (d < 1 || d > last) {
    return {
      error: `${d} ${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)} does not exist. Did you mean ${last} ${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)}?`,
      suggestion: `${y}-${pad(m)}-${pad(last)}`,
    };
  }
  return { iso: `${y}-${pad(m)}-${pad(d)}` };
}

// How a date shows inside a text field: 25/11/2026
export const toFieldText = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
