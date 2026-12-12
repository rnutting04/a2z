import { useMemo, useState } from 'react';
import type { Store } from '../App';
import { downloadCsv } from '../csv';
import { addDays, dateLabel, daysList, money, signed, today, tone, units } from '../format';
import { carryForward, runningTotal } from '../ledger';
import { Chart, Chip, Field, profitText, profitTone, Stats, sum, typeLabel, TypeTag } from '../ui';

const round = (n: number) => Math.round(n * 100) / 100;

export function Report({ store: { data, L }, item: initial }: { store: Store; item: string }) {
  const T = today();
  const quarter = String(Math.floor((Number(T.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0');
  const presets = [
    { id: 'Last 30 days', from: addDays(T, -29) },
    { id: 'This month', from: T.slice(0, 8) + '01' },
    { id: 'This quarter', from: `${T.slice(0, 4)}-${quarter}-01` },
    { id: 'Year to date', from: T.slice(0, 4) + '-01-01' },
  ];
  const start = presets[initial ? 3 : 0];
  const [preset, setPreset] = useState(start.id);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(T);
  const [picked, setPicked] = useState(initial);
  const item = L.items[picked];
  const all = !item;

  const bad = !from || !to || from > to;
  const { rows, exps, series, activity } = useMemo(() => {
    const inRange = (d: string) => !bad && d >= from && d <= to;
    const rows = L.rows.filter((r) => inRange(r.date) && (!item || r.key === item.key));
    const exps = item ? [] : data.expenses.filter((x) => inRange(x.date));
    const changes = [
      ...rows.filter((r) => r.profit !== null).map((r) => ({ date: r.date, v: r.profit! })),
      ...exps.map((x) => ({ date: x.date, v: -x.amount })),
    ];
    const series = bad ? [{ date: today(), v: 0 }] : carryForward(runningTotal(changes), daysList(from, to), 0);
    // Newest first. Rows are already in ledger order; expenses go on top of their day.
    const activity = [
      ...rows.map((r) => ({
        id: r.id, date: r.date, type: r.type, name: r.name, qty: r.qty as number | null, price: r.price, total: r.total, profit: r.profit,
        detail: `${typeLabel(r.type)} · ${r.qty} × ${money(r.price)} · ${dateLabel(r.date)}`,
      })),
      ...exps.map((x) => ({
        id: 'x' + x.id, date: x.date, type: 'expense' as const, name: `${x.desc} (${x.category})`, qty: null, price: 0, total: x.amount, profit: -x.amount,
        detail: `Expense · ${x.category} · ${dateLabel(x.date)}`,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date)).reverse();
    return { rows, exps, series, activity };
  }, [L, data, from, to, bad, item]);

  const totals = (type: string) => rows.filter((r) => r.type === type).reduce((a, r) => ({ total: a.total + r.total, qty: a.qty + r.qty }), { total: 0, qty: 0 });
  const bought = totals('buy');
  const sold = totals('sell');
  const realized = rows.reduce((a, r) => a + (r.profit ?? 0), 0);
  const net = realized - sum(exps);
  const name = item?.name ?? 'All items';
  const chartTitle = all ? 'Net profit over this range' : 'Realized profit over this range';

  const exportCsv = () => downloadCsv(`a2z-report-${from}-to-${to}.csv`, [
    ['Date', 'Item', 'Type', 'Quantity', 'Price each', 'Total', 'Profit'],
    ...activity.map((r) => [r.date, r.name, typeLabel(r.type), r.qty ?? '', r.qty === null ? '' : round(r.price), round(r.total), r.profit === null ? '' : round(r.profit)]),
  ]);

  return (
    <div className="stack">
      <div className="spread end">
        <div>
          <h1>Report</h1>
          <p className="lede">{bad ? name : `${name} · ${dateLabel(from)} to ${dateLabel(to)}`}</p>
        </div>
        <div className="actions no-print">
          <button className="btn" disabled={bad} onClick={exportCsv}>Export CSV</button>
          <button className="btn" disabled={bad} onClick={() => window.print()}>Export PDF</button>
        </div>
      </div>

      <section className="panel filters no-print" aria-label="Report filters">
        <div>
          <div className="label">Date range</div>
          <div className="chips">
            {presets.map((p) => <Chip key={p.id} on={preset === p.id} pick={() => { setPreset(p.id); setFrom(p.from); setTo(T); }}>{p.id}</Chip>)}
            <Chip on={preset === 'Custom'} pick={() => setPreset('Custom')}>Custom</Chip>
          </div>
          <div className="dates">
            <Field id="range-from" label="From" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreset('Custom'); }} />
            <Field id="range-to" label="To" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreset('Custom'); }} />
          </div>
        </div>
        <div>
          <div className="label">Item</div>
          <div className="chips scroll">
            <Chip on={all} pick={() => setPicked('')}>All items</Chip>
            {L.list.map((it) => <Chip key={it.key} on={it === item} pick={() => setPicked(it.key)}>{it.name}</Chip>)}
          </div>
        </div>
      </section>

      <Stats stats={[
        { label: 'Bought', value: money(bought.total), sub: units(bought.qty) },
        { label: 'Sold', value: money(sold.total), sub: units(sold.qty) },
        { label: 'Expenses', value: all ? money(sum(exps)) : '—', sub: all ? `${exps.length} in this range` : 'Shown for all items only' },
        { label: all ? 'Net profit' : 'Realized profit', value: signed(net), sub: all ? `Realized ${signed(realized)} minus expenses` : 'Sales and trades', tone: tone(net) },
      ]} />

      <section className="panel" aria-label="Profit over this range">
        <h2>{chartTitle}</h2>
        <Chart series={series} label={chartTitle} />
      </section>

      <section className="panel flush" aria-label="Activity in this range">
        <h2 className="pad">Activity</h2>
        <div className="row head cols-report">
          <div>Date</div><div>Item</div><div>Type</div><div>Quantity</div><div>Price each</div><div>Total</div><div>Profit</div>
        </div>
        {activity.map((r) => (
          <div className="row cols-report" key={r.id}>
            <div className="wide">{dateLabel(r.date)}</div>
            <div className="wide medium">{r.name}</div>
            <div className="wide"><TypeTag type={r.type} /></div>
            <div className="narrow"><div className="bold">{r.name}</div><div className="cell-sub13">{r.detail}</div></div>
            <div className="wide">{r.qty ?? '—'}</div>
            <div className="wide">{r.qty === null ? '—' : money(r.price)}</div>
            <div className="wide bold">{money(r.total)}</div>
            <div className={'bold ' + profitTone(r.profit)}>{profitText(r.profit)}</div>
          </div>
        ))}
        {activity.length === 0 && <p className="empty">{bad ? 'Choose a From date that is on or before the To date.' : 'No activity in this date range.'}</p>}
      </section>
    </div>
  );
}
