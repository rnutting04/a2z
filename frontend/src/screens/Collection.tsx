import { useMemo, useState } from 'react';
import type { Store } from '../App';
import { addDays, dateLabel, daysList, isZero, money, plural, signed, today, tone, units } from '../format';
import { carryForward, runningTotal } from '../ledger';
import { Chart, Chip, Field, Spark, Stats, sum } from '../ui';

const RANGES = [
  { id: '1M', days: 30, text: 'the last month' },
  { id: '3M', days: 91, text: 'the last 3 months' },
  { id: '6M', days: 182, text: 'the last 6 months' },
  { id: '1Y', days: 365, text: 'the last year' },
  { id: 'All', days: 0, text: 'all time' },
];

export function Collection({ store: { data, L, go } }: { store: Store }) {
  const [metric, setMetric] = useState<'cost' | 'net'>('cost');
  const [range, setRange] = useState(RANGES[1]);
  const [search, setSearch] = useState('');
  const T = today();
  const cost = metric === 'cost';

  const series = useMemo(() => {
    const changes = [
      ...L.rows.filter((r) => r.profit !== null).map((r) => ({ date: r.date, v: r.profit! })),
      ...data.expenses.map((x) => ({ date: x.date, v: -x.amount })),
    ];
    const events = cost ? L.rows.map((r) => ({ date: r.date, v: r.portCost })) : runningTotal(changes);
    const first = [L.rows[0]?.date, ...data.expenses.map((x) => x.date)].filter(Boolean).sort()[0];
    const from = range.days ? addDays(T, -range.days) : first && first < T ? first : addDays(T, -30);
    return carryForward(events, daysList(from, T), 0);
  }, [L, data, cost, range, T]);

  const last = series[series.length - 1].v;
  const change = last - series[0].v;
  const query = search.trim().toLowerCase();
  const visible = L.list.filter((it) => it.key.includes(query)).sort((a, b) => Number(a.qty === 0) - Number(b.qty === 0));

  const sparks = useMemo(() => {
    const days = daysList(addDays(T, -90), T);
    return Object.fromEntries(L.list.map((it) => [it.key, carryForward(L.rows.filter((r) => r.key === it.key).map((r) => ({ date: r.date, v: r.itemCost })), days, 0)]));
  }, [L, T]);

  return (
    <div className="stack">
      <section className="panel" aria-label="Collection overview">
        <div className="spread top">
          <div>
            <div className="hero-label">{cost ? 'Total cost of what you hold' : 'Net profit (sales and trades, minus expenses)'}</div>
            <div className="hero-value">{cost ? money(last) : signed(last)}</div>
            <div className={'hero-change ' + (cost ? 'muted' : tone(change))}>{isZero(change) ? 'No change' : signed(change)} over {range.text}</div>
          </div>
          <div className="chip-rows">
            <div className="chips">
              <Chip on={cost} pick={() => setMetric('cost')}>Total cost</Chip>
              <Chip on={!cost} pick={() => setMetric('net')}>Net profit</Chip>
            </div>
            <div className="chips ranges">
              {RANGES.map((r) => <Chip key={r.id} on={r === range} pick={() => setRange(r)}>{r.id}</Chip>)}
            </div>
          </div>
        </div>
        <Chart series={series} label={cost ? 'Total cost over time' : 'Net profit over time'} />
      </section>

      <Stats stats={[
        { label: 'Quantity', value: String(L.list.reduce((a, it) => a + it.qty, 0)), sub: 'Units you still hold' },
        { label: 'Items', value: String(L.list.length), sub: 'Unique item names' },
        { label: 'Realized profit', value: signed(L.realizedTotal), sub: 'From sales and trades', tone: tone(L.realizedTotal) },
        { label: 'Expenses', value: money(sum(data.expenses)), sub: 'All time' },
      ]} />

      <section className="panel flush" aria-label="Items">
        <div className="spread end pad">
          <h1 className="h-table">Collection</h1>
          <div className="search"><Field small id="search" type="search" label="Search items" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>
        <div className="row head cols-collection">
          <div>Item</div><div>Last 90 days</div><div>Total cost</div><div>Quantity</div><div>Per unit cost</div><div>Realized profit</div>
        </div>
        {visible.map((it) => {
          const avg = it.qty > 0 ? money(it.cost / it.qty) : '—';
          return (
            <div className="row cols-collection" key={it.key}>
              <div>
                <div className="item-name">
                  <button onClick={() => go('item/' + encodeURIComponent(it.key))}>{it.name}</button>
                  {it.qty === 0 && <span className="tag plain">Sold out</span>}
                </div>
                <div className="item-sub">{plural(it.count, 'entry', 'entries')} · last {dateLabel(it.last)}</div>
              </div>
              <div className="wide"><Spark series={sparks[it.key]} /></div>
              <div className="bold">{money(it.cost)}<div className="narrow cell-sub">{it.qty > 0 ? `${units(it.qty)} · ${avg} each` : '0 units'}</div></div>
              <div className="wide">{it.qty}</div>
              <div className="wide">{avg}</div>
              <div className={'wide bold ' + (it.outs ? tone(it.realized) : 'muted')}>{it.outs ? signed(it.realized) : '—'}</div>
            </div>
          );
        })}
        {visible.length === 0 && <p className="empty">{L.list.length ? 'No items match that search.' : 'Nothing here yet. Select Add entry to record your first purchase.'}</p>}
      </section>
    </div>
  );
}
