import { useMemo, useState, type InputHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import type { Expense } from './api';
import { dateLabel, money, moneyShort, shortDate, signed, tone } from './format';
import type { Point, Row } from './ledger';

export function Field({ label, small, ...input }: { label: string; small?: boolean; id: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={small ? 'field small' : 'field'}>
      <label htmlFor={input.id}>{label}</label>
      <input autoComplete="off" {...input} />
    </div>
  );
}

export function Chip({ on, pick, children }: { on?: boolean; pick: () => void; children: ReactNode }) {
  return <button type="button" className="chip" aria-pressed={on} onClick={pick}>{children}</button>;
}

export interface Stat { label: string; value: string; sub: string; tone?: string }
export function Stats({ stats }: { stats: Stat[] }) {
  return (
    <div className="stats">
      {stats.map((s) => (
        <div className="stat" key={s.label}>
          <div className="stat-label">{s.label}</div>
          <div className={'stat-value ' + (s.tone ?? '')}>{s.value}</div>
          <div className="stat-sub">{s.sub}</div>
        </div>
      ))}
    </div>
  );
}

const TYPE_LABEL = { buy: 'Buy', sell: 'Sell', tradein: 'Trade in', tradeout: 'Trade out', expense: 'Expense' };
export const typeLabel = (t: keyof typeof TYPE_LABEL) => TYPE_LABEL[t];
export function TypeTag({ type }: { type: keyof typeof TYPE_LABEL }) {
  return <span className={'tag ' + type}>{TYPE_LABEL[type]}</span>;
}
export const profitText = (p: Row['profit']) => (p === null ? '—' : signed(p));
export const profitTone = (p: Row['profit']) => (p === null ? 'muted' : tone(p));
export const sum = (list: Expense[]) => list.reduce((a, x) => a + x.amount, 0);

/* ---------- charts ---------- */
function niceTicks(min: number, max: number, count: number) {
  const raw = (max - min || 1) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) out.push(Math.round(t * 100) / 100);
  return out;
}

const pct = (n: number) => n.toFixed(2) + '%';

/** Area chart of one value per day. A null value leaves a gap. */
export function Chart({ series, label }: { series: Point<number | null>[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = series.length;
  const X = (i: number) => (n > 1 ? (i / (n - 1)) * 1000 : 500);

  const { line, area, ticks, Y } = useMemo(() => {
    let min = 0;
    let max = 0;
    for (const { v } of series) if (v !== null) { min = Math.min(min, v); max = Math.max(max, v); }
    if (max === min) max = min + 100;
    const ticks = niceTicks(min, max, 4);
    min = ticks[0];
    max = ticks[ticks.length - 1];
    const Y = (v: number) => 1000 - ((v - min) / (max - min)) * 1000;
    let line = '';
    let open = false;
    let gap = false;
    series.forEach((p, i) => {
      if (p.v === null) { open = false; gap = true; return; }
      line += `${open ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.v).toFixed(1)} `;
      open = true;
    });
    const y0 = Y(0).toFixed(1);
    return { line, ticks, Y, area: !gap && n > 1 ? `${line}L1000 ${y0} L0 ${y0} Z` : '' };
  }, [series]);

  const xIdx = [...new Set(n > 1 ? [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1] : [0])];
  const shift = (k: number) => (n === 1 ? '-50%' : k === 0 ? '0' : k === xIdx.length - 1 ? '-100%' : '-50%');
  const point = hover !== null && hover < n ? series[hover] : null;
  const left = hover === null ? 0 : X(hover) / 10;

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1))) * (n - 1)));
  };
  const last = series[n - 1]?.v;

  return (
    <>
      <div className="chart" role="img" aria-label={`${label}. Latest value ${last == null ? 'none' : money(last)}.`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <div key={t}>
            <div className="gridline" style={{ top: pct(Y(t) / 10) }} />
            <div className="ytick" style={{ top: pct(Y(t) / 10) }}>{moneyShort(t)}</div>
          </div>
        ))}
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          <path d={area} fill="rgba(139,140,255,0.14)" />
          <path d={line} className="stroke" />
        </svg>
        {point && point.v !== null && (
          <div className="hover">
            <div className="hover-line" style={{ left: pct(left) }} />
            <div className="hover-dot" style={{ left: pct(left), top: pct(Y(point.v) / 10) }} />
            <div className="tip" style={{ left: pct(Math.min(86, Math.max(14, left))) }}>
              <div>{dateLabel(point.date)}</div>
              <strong>{money(point.v)}</strong>
            </div>
          </div>
        )}
      </div>
      <div className="xticks" aria-hidden="true">
        {xIdx.map((i, k) => <div key={i} style={{ left: pct(X(i) / 10), transform: `translateX(${shift(k)})` }}>{shortDate(series[i].date)}</div>)}
      </div>
    </>
  );
}

export function Spark({ series }: { series: Point[] }) {
  const vals = Array.from({ length: 30 }, (_, i) => series[Math.round((i / 29) * (series.length - 1))].v);
  const min = Math.min(0, ...vals);
  const span = Math.max(...vals) - min || 1;
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${((i / 29) * 100).toFixed(1)} ${(30 - ((v - min) / span) * 28).toFixed(1)}`).join(' ');
  return <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d={d} className="stroke" /></svg>;
}
