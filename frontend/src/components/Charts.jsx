import { useEffect, useRef, useState } from "react";
import { formatShort, monthShort, weekday } from "../lib/dates.js";

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceTicks(min, max, count = 4) {
  if (max === min) { max += 1; min -= 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

const C = { temp: "var(--d-temp)", rain: "var(--d-rain)", humid: "var(--d-humid)", ink: "var(--ink)", grid: "rgba(18,51,45,.14)" };

/** Seven-day forecast: temperature range on top, rainfall (axis from 0) below. */
export function ForecastChart({ days }) {
  const [ref, W] = useWidth();
  const [active, setActive] = useState(null);
  const compact = W < 480;
  const padL = 38, padR = 12;
  const H1 = 150, H2 = 100, top = 18, gap = 34, bottom = 28;
  const H = top + H1 + gap + H2 + bottom;
  const n = days.length;
  const x = (i) => padL + ((W - padL - padR) * (i + 0.5)) / n;

  const tempTicks = niceTicks(Math.min(...days.map((d) => d.min)) - 1, Math.max(...days.map((d) => d.max)) + 1, 3);
  const tLo = tempTicks[0], tHi = tempTicks[tempTicks.length - 1];
  const yT = (v) => top + H1 - ((v - tLo) / (tHi - tLo)) * H1;
  const rainMax = niceTicks(0, Math.max(5, ...days.map((d) => d.rain)), 2);
  const rHi = rainMax[rainMax.length - 1];
  const rTop = top + H1 + gap;
  const yR = (v) => rTop + H2 - (v / rHi) * H2;
  const barW = Math.min(34, ((W - padL - padR) / n) * 0.55);

  const maxLine = days.map((d, i) => `${x(i)},${yT(d.max)}`).join(" ");
  const minLine = days.map((d, i) => `${x(i)},${yT(d.min)}`).join(" ");
  const band = `${maxLine} ${[...days].map((d, i) => `${x(i)},${yT(d.min)}`).reverse().join(" ")}`;
  const a = active !== null ? days[active] : null;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg width={W} height={H} role="img" aria-label="Seven-day forecast chart. The same numbers are in the table below.">
        <text x={padL} y={11} fontSize="12" fill={C.ink} fontWeight="600">Temperature (°C)</text>
        {tempTicks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={yT(t)} y2={yT(t)} stroke={C.grid} />
            <text x={padL - 6} y={yT(t) + 4} fontSize="11" textAnchor="end" fill={C.ink}>{t}</text>
          </g>
        ))}
        <polygon points={band} fill={C.temp} opacity="0.14" />
        <polyline points={maxLine} fill="none" stroke={C.temp} strokeWidth="2.5" />
        <polyline points={minLine} fill="none" stroke={C.temp} strokeWidth="2" strokeDasharray="5 4" />
        {days.map((d, i) => (
          <g key={d.date}>
            <circle cx={x(i)} cy={yT(d.max)} r="4" fill={C.temp} />
            <circle cx={x(i)} cy={yT(d.min)} r="3.5" fill="#fff" stroke={C.temp} strokeWidth="2" />
            <text x={x(i)} y={yT(d.max) - 9} textAnchor="middle" fontSize="11.5" fontWeight="600" fill={C.ink}>{Math.round(d.max)}°</text>
            <text x={x(i)} y={yT(d.min) + 18} textAnchor="middle" fontSize="11" fill={C.ink}>{Math.round(d.min)}°</text>
          </g>
        ))}

        <text x={padL} y={rTop - 12} fontSize="12" fill={C.ink} fontWeight="600">Rain (mm)</text>
        {rainMax.map((t) => (
          <g key={`r${t}`}>
            <line x1={padL} x2={W - padR} y1={yR(t)} y2={yR(t)} stroke={C.grid} />
            <text x={padL - 6} y={yR(t) + 4} fontSize="11" textAnchor="end" fill={C.ink}>{t}</text>
          </g>
        ))}
        {days.map((d, i) => (
          <g key={`b${d.date}`}>
            <rect x={x(i) - barW / 2} y={yR(d.rain)} width={barW} height={Math.max(0, rTop + H2 - yR(d.rain))} rx="3" fill={C.rain} />
            <text x={x(i)} y={Math.min(yR(d.rain) - 5, rTop + H2 - 4)} textAnchor="middle" fontSize="11" fill={C.ink}>
              {d.rain >= 0.5 ? Math.round(d.rain * 10) / 10 : "0"}
            </text>
            <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11.5" fill={C.ink} fontWeight={i === 0 ? 700 : 400}>
              {i === 0 ? "Today" : compact ? weekday(d.date).slice(0, 2) : weekday(d.date)}
            </text>
          </g>
        ))}
        {days.map((d, i) => (
          <rect
            key={`h${d.date}`} x={x(i) - (W - padL - padR) / n / 2} y={top} width={(W - padL - padR) / n} height={H - top - bottom + 6}
            fill="transparent" tabIndex={0} role="img" style={{ outline: "none" }}
            aria-label={`${weekday(d.date)} ${formatShort(d.date)}: ${Math.round(d.min)} to ${Math.round(d.max)} degrees, ${d.rain} millimetres of rain, ${Math.round(d.prob * 100)} percent chance`}
            onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          />
        ))}
        {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={H - bottom} stroke={C.ink} strokeDasharray="3 3" opacity="0.5" />}
      </svg>
      {a && (
        <div className="box tight xs" style={{ position: "absolute", top: 0, left: Math.min(Math.max(x(active) - 80, 0), W - 170), width: 160, pointerEvents: "none", padding: 10 }}>
          <strong>{weekday(a.date)} {formatShort(a.date)}</strong><br />
          {Math.round(a.min)} to {Math.round(a.max)} °C<br />
          {a.rain} mm rain, {Math.round(a.prob * 100)}% chance
        </div>
      )}
      <div className="row xs" style={{ gap: 16, marginTop: 4 }}>
        <span><svg width="26" height="8" aria-hidden="true"><line x1="0" x2="26" y1="4" y2="4" stroke={C.temp} strokeWidth="2.5" /></svg> Daily high</span>
        <span><svg width="26" height="8" aria-hidden="true"><line x1="0" x2="26" y1="4" y2="4" stroke={C.temp} strokeWidth="2" strokeDasharray="5 4" /></svg> Night low</span>
        <span><svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="2" fill={C.rain} /></svg> Rain</span>
      </div>
    </div>
  );
}

/** Rain per month (bars from 0) with the average temperature written under each month. */
export function OutlookChart({ months }) {
  const [ref, W] = useWidth();
  const padL = 40, padR = 8, top = 22, H1 = 150, bottom = 52;
  const H = top + H1 + bottom;
  const ticks = niceTicks(0, Math.max(...months.map((m) => m.rain), 50), 3);
  const hi = ticks[ticks.length - 1];
  const slot = (W - padL - padR) / months.length;
  const bw = Math.min(56, slot * 0.6);
  const y = (v) => top + H1 - (v / hi) * H1;
  const label = { wet: "Wet", mixed: "Mixed", dry: "Dry" };
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label="Expected rain and temperature for each of the next months. The same numbers are in the table below.">
        <text x={padL} y={12} fontSize="12" fontWeight="600" fill={C.ink}>Rain (mm per month)</text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={C.grid} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.ink}>{t}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const cx = padL + slot * (i + 0.5);
          const fill = m.w === "wet" ? C.rain : m.w === "mixed" ? "#6fa4ea" : "#c5d9f4";
          return (
            <g key={m.m}>
              <rect x={cx - bw / 2} y={y(m.rain)} width={bw} height={top + H1 - y(m.rain)} rx="4" fill={fill} stroke={C.rain} strokeWidth="1.5" />
              <text x={cx} y={y(m.rain) - 6} textAnchor="middle" fontSize="12" fontWeight="600" fill={C.ink}>{m.rain}</text>
              <text x={cx} y={top + H1 + 17} textAnchor="middle" fontSize="12" fontWeight={i === 0 ? 700 : 500} fill={C.ink}>{monthShort(m.m)}</text>
              <text x={cx} y={top + H1 + 32} textAnchor="middle" fontSize="11" fill={C.ink}>{label[m.w]}</text>
              <text x={cx} y={top + H1 + 46} textAnchor="middle" fontSize="11" fill={C.temp}>{m.t}°C</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Line chart over time for station history. Values can be shown from zero. */
export function LineChart({ points, unit, color = C.temp, label, zero = false, height = 170 }) {
  const [ref, W] = useWidth();
  const [active, setActive] = useState(null);
  const padL = 42, padR = 10, top = 16, bottom = 26;
  const H = height;
  if (points.length < 2) return <div ref={ref} />;
  const vals = points.map((p) => p.y);
  const ticks = niceTicks(zero ? 0 : Math.min(...vals), Math.max(...vals), 3);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
  const y = (v) => top + (H - top - bottom) - ((v - lo) / (hi - lo || 1)) * (H - top - bottom);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.t)},${y(p.y)}`).join(" ");
  const fmt = (t) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(t));
  const near = (clientX, rect) => {
    const t = t0 + ((clientX - rect.left - padL) / (W - padL - padR)) * (t1 - t0);
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.t - t) < Math.abs(points[best].t - t)) best = i; });
    return best;
  };
  const p = active !== null ? points[active] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg
        width={W} height={H} role="img" aria-label={`${label} over time. The same readings are in the table below.`}
        tabIndex={0}
        onMouseMove={(e) => setActive(near(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onMouseLeave={() => setActive(null)}
        onFocus={() => setActive(points.length - 1)} onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); setActive((a) => Math.max(0, (a ?? points.length - 1) - 1)); }
          if (e.key === "ArrowRight") { e.preventDefault(); setActive((a) => Math.min(points.length - 1, (a ?? 0) + 1)); }
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={C.grid} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.ink}>{t}</text>
          </g>
        ))}
        <text x={padL} y={10} fontSize="11" fill={C.ink} fontWeight="600">{label} ({unit})</text>
        <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
        <text x={padL} y={H - 6} fontSize="11" fill={C.ink}>{fmt(t0)}</text>
        <text x={W - padR} y={H - 6} fontSize="11" textAnchor="end" fill={C.ink}>{fmt(t1)}</text>
        {p && (<><line x1={x(p.t)} x2={x(p.t)} y1={top} y2={H - bottom} stroke={C.ink} strokeDasharray="3 3" opacity=".5" /><circle cx={x(p.t)} cy={y(p.y)} r="5" fill={color} /></>)}
      </svg>
      {p && <div className="box tight xs" style={{ position: "absolute", top: 0, right: 0, pointerEvents: "none", padding: 8 }}>{fmt(p.t)}: <strong>{p.y} {unit}</strong></div>}
    </div>
  );
}

/** Simple column chart from zero: one bar per item, with the values written on the axis. */
export function BarsChart({ items, label, height = 170, color = "var(--sky)" }) {
  const [ref, W] = useWidth();
  const [active, setActive] = useState(null);
  const padL = 30, padR = 8, top = 18, bottom = 24;
  const max = Math.max(1, ...items.map((i) => i.value));
  const ticks = niceTicks(0, max, 3);
  const hi = ticks[ticks.length - 1];
  const slot = (W - padL - padR) / items.length;
  const bw = Math.max(3, Math.min(22, slot * 0.7));
  const y = (v) => top + (height - top - bottom) * (1 - v / hi);
  const every = Math.ceil(items.length / Math.max(2, Math.floor((W - padL) / 64)));
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg width={W} height={height} role="img" aria-label={`${label}. The same numbers are in the table.`}>
        {ticks.map((t) => (
          <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={C.grid} /><text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.ink}>{t}</text></g>
        ))}
        {items.map((it, i) => {
          const cx = padL + slot * (i + 0.5);
          return (
            <g key={it.key}>
              <rect x={cx - bw / 2} y={y(it.value)} width={bw} height={Math.max(0, height - bottom - y(it.value))} rx="2" fill={color} opacity={active === i ? 1 : 0.85} />
              {i % every === 0 && <text x={cx} y={height - 7} textAnchor="middle" fontSize="11" fill={C.ink}>{it.label}</text>}
              <rect x={cx - slot / 2} y={top} width={slot} height={height - top - bottom} fill="transparent"
                onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} />
            </g>
          );
        })}
      </svg>
      {active !== null && (
        <div className="box tight xs" style={{ position: "absolute", top: 0, right: 0, padding: 8, pointerEvents: "none" }}>{items[active].tip}</div>
      )}
    </div>
  );
}
