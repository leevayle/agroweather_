export const dash = "--";

export const num = (v, digits = 0) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? dash : Number(v).toFixed(digits);

const DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compass = (deg) =>
  deg === null || deg === undefined ? dash : DIRS[Math.round((((Number(deg) % 360) + 360) % 360) / 22.5) % 16];

export function ago(iso, now = Date.now()) {
  if (!iso) return "never";
  const ms = now - new Date(iso.endsWith("Z") || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`).getTime();
  const min = Math.round(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.round(hr / 24);
  return `${day} ${day === 1 ? "day" : "days"} ago`;
}

export const minutesSince = (iso) => {
  if (!iso) return Infinity;
  const stamp = iso.endsWith("Z") || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`;
  return (Date.now() - new Date(stamp).getTime()) / 60000;
};

export const clockTime = (ms) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(ms));

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
