import type { Store } from '../App';
import { dateLabel, money, monthLabel, plural, signed, today, tone } from '../format';
import { Stats, sum } from '../ui';
import { CATEGORIES } from './AddEntry';

export function Expenses({ store: { data, L, go, remove } }: { store: Store }) {
  const T = today();
  const year = T.slice(0, 4);
  const inYear = data.expenses.filter((x) => x.date.startsWith(year));
  const net = L.realizedTotal - sum(data.expenses);
  const bars = CATEGORIES.map((label) => ({ label, amount: sum(inYear.filter((x) => x.category === label)) }))
    .filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const list = [...data.expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  return (
    <div className="stack">
      <div className="spread end">
        <div>
          <h1>Expenses</h1>
          <p className="lede">Business costs like shipping, supplies and fees. Mark the ones you can write off.</p>
        </div>
        <button className="btn primary" onClick={() => go('add-expense')}>Add expense</button>
      </div>
      <Stats stats={[
        { label: 'This month', value: money(sum(data.expenses.filter((x) => x.date.startsWith(T.slice(0, 7))))), sub: monthLabel(T) },
        { label: 'This year', value: money(sum(inYear)), sub: plural(inYear.length, 'expense') },
        { label: 'Write-offs this year', value: money(sum(inYear.filter((x) => x.deductible))), sub: 'Marked as deductible' },
        { label: 'Net profit', value: signed(net), sub: 'Realized profit minus expenses', tone: tone(net) },
      ]} />
      <div className="split">
        <section className="panel by-category" aria-label="Spending by category">
          <h2>By category, {year}</h2>
          <div className="bars">
            {bars.map((b) => (
              <div key={b.label}>
                <div className="bar-label"><span>{b.label}</span><span className="bold">{money(b.amount)}</span></div>
                <div className="bar"><div style={{ width: `${(b.amount / bars[0].amount) * 100}%` }} /></div>
              </div>
            ))}
            {bars.length === 0 && <p className="lede">No expenses this year.</p>}
          </div>
        </section>
        <section className="panel flush all-expenses" aria-label="All expenses">
          <h2 className="pad">All expenses</h2>
          {list.map((x) => (
            <div className="expense-row" key={x.id}>
              <div>
                <div className="bold">{x.desc}</div>
                <div className="cell-sub13">{dateLabel(x.date)} · {x.category}</div>
              </div>
              <div className="expense-end">
                <span className={'tag small ' + (x.deductible ? 'writeoff' : 'plain')}>{x.deductible ? 'Write-off' : 'Personal'}</span>
                <span className="amount">{money(x.amount)}</span>
                <button className="delete" aria-label={`Delete expense ${x.desc}`} onClick={() => remove('expenses', x.id, `the expense “${x.desc}”`)}>Delete</button>
              </div>
            </div>
          ))}
          {list.length === 0 && <p className="empty">No expenses yet.</p>}
        </section>
      </div>
    </div>
  );
}
