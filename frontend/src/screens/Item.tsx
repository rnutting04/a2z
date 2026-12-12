import { useMemo, useState } from 'react';
import type { Store } from '../App';
import { addDays, dateLabel, daysList, money, plural, signed, today, tone, units } from '../format';
import { carryForward, type Item } from '../ledger';
import { Chart, Chip, profitText, profitTone, Stats, typeLabel, TypeTag } from '../ui';

export function ItemScreen({ store: { L, go, remove }, item: it }: { store: Store; item: Item }) {
  const [unit, setUnit] = useState(false);
  const T = today();
  const rows = useMemo(() => L.rows.filter((r) => r.key === it.key), [L, it.key]);
  const series = useMemo(() => {
    const start = addDays(rows[0].date < T ? rows[0].date : T, -3);
    const events = rows.map((r) => ({ date: r.date, v: unit ? (r.qtyAfter > 0 ? r.avgAfter : null) : r.itemCost }));
    return carryForward<number | null>(events, daysList(start, T), unit ? null : 0);
  }, [rows, unit, T]);
  const title = unit ? 'Per unit cost over time' : 'Total cost over time';
  const avg = it.qty > 0 ? money(it.cost / it.qty) : '—';

  return (
    <div className="stack">
      <div>
        <button className="link" onClick={() => go('collection')}>Back to collection</button>
        <div className="spread">
          <h1>{it.name}</h1>
          <div className="actions">
            <button className="btn" onClick={() => go('report/' + encodeURIComponent(it.key))}>Report for this item</button>
            <button className="btn primary" onClick={() => go('add/' + encodeURIComponent(it.name))}>Add entry for this item</button>
          </div>
        </div>
      </div>

      <Stats stats={[
        { label: 'Total cost', value: money(it.cost), sub: 'For units you still hold' },
        { label: 'Quantity', value: String(it.qty), sub: plural(it.count, 'entry', 'entries') + ' combined' },
        { label: 'Per unit cost', value: avg, sub: 'Average' },
        { label: 'Realized profit', value: it.outs ? signed(it.realized) : '—', sub: it.outs ? `From ${money(it.sold)} in sales and trades` : 'Nothing sold yet', tone: it.outs ? tone(it.realized) : 'muted' },
      ]} />

      <section className="panel" aria-label="Cost over time">
        <div className="spread">
          <div>
            <h2>{title}</h2>
            <p className="lede">{it.qty > 0 ? `${money(it.cost)} total cost ÷ ${units(it.qty)} = ${avg} per unit` : 'All units have been sold or traded.'}</p>
          </div>
          <div className="chips">
            <Chip on={!unit} pick={() => setUnit(false)}>Total cost</Chip>
            <Chip on={unit} pick={() => setUnit(true)}>Per unit cost</Chip>
          </div>
        </div>
        <Chart series={series} label={title} />
      </section>

      <section className="panel flush" aria-label="Activity">
        <h2 className="pad">Activity</h2>
        <div className="row head cols-item">
          <div>Date</div><div>Type</div><div>Quantity</div><div>Price each</div><div>Total</div><div>Average after</div><div>Profit</div><div />
        </div>
        {[...rows].reverse().map((r) => {
          const after = r.qtyAfter > 0 ? money(r.avgAfter) : 'Sold out';
          return (
            <div className="row cols-item" key={r.id}>
              <div className="wide">{dateLabel(r.date)}</div>
              <div className="wide"><TypeTag type={r.type} /></div>
              <div className="narrow">
                <div className="bold">{typeLabel(r.type)}: {r.qty} × {money(r.price)}</div>
                <div className="cell-sub13">{dateLabel(r.date)} · average after {after}</div>
              </div>
              <div className="wide">{r.qty}</div>
              <div className="wide">{money(r.price)}</div>
              <div className="wide bold">{money(r.total)}</div>
              <div className="wide">{after}</div>
              <div className={'bold ' + profitTone(r.profit)}>{profitText(r.profit)}</div>
              <div>
                {r.entryId !== undefined
                  ? <button className="delete" aria-label={`Delete ${typeLabel(r.type)} on ${dateLabel(r.date)}`} onClick={() => remove('entries', r.entryId!, `this ${r.type === 'buy' ? 'purchase' : 'sale'} of ${it.name}`)}>Delete</button>
                  : <button className="delete" aria-label="View trade" onClick={() => go('trades')}>View</button>}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
