import { useState, type FormEvent } from 'react';
import type { NewEntry, NewExpense } from '../api';
import type { Store } from '../App';
import { clean, keyOf, money, monthLabel, signed, today, tone } from '../format';
import { buildLedger, type Item } from '../ledger';
import { Chip, Field, sum } from '../ui';

export const CATEGORIES = ['Shipping', 'Supplies', 'Fees', 'Events and travel', 'Other'];
const TYPES = [
  { id: 'buy', label: 'I bought', hint: 'Add to collection' },
  { id: 'sell', label: 'I sold', hint: 'For cash' },
  { id: 'expense', label: 'Expense', hint: 'Fees, shipping, supplies' },
  { id: 'trade', label: 'Trade', hint: 'Items or cash swapped' },
] as const;
type FormType = 'buy' | 'sell' | 'expense';

type Draft =
  | { kind: 'error'; error: string; stock?: boolean }
  | { kind: 'expense'; expense: NewExpense }
  | { kind: 'item'; entry: NewEntry; before?: Item; after: Item; profit: number | null };

export function AddEntry({ store: { data, L, go, add }, kind, name }: { store: Store; kind: FormType; name: string }) {
  const [form, setForm] = useState({ type: kind, name, qty: '1', price: '', date: today(), category: 'Shipping', deductible: true });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const set = (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setServerError(''); };
  const isExpense = form.type === 'expense';

  const evaluate = (): Draft => {
    const fail = (error: string, stock = false): Draft => ({ kind: 'error', error, stock });
    const name = clean(form.name);
    const price = form.price === '' ? NaN : Math.round(Number(form.price) * 100) / 100;
    if (form.type === 'expense') {
      if (!name) return fail('Describe what the expense was for.');
      if (!(price > 0)) return fail('Enter an amount greater than $0.');
      if (!form.date) return fail('Choose a date.');
      return { kind: 'expense', expense: { date: form.date, desc: name, category: form.category, amount: price, deductible: form.deductible } };
    }
    const qty = Number(form.qty);
    if (!name) return fail('Enter an item name.');
    if (!Number.isInteger(qty) || qty < 1) return fail('Quantity must be a whole number of 1 or more.');
    if (!(price >= 0)) return fail('Enter a price of $0 or more.');
    if (!form.date) return fail('Choose a date.');
    const key = keyOf(name);
    const before = L.items[key];
    if (form.type === 'sell' && !before) return fail(`${name} isn’t in your collection, so it can’t be sold yet.`, true);
    const entry: NewEntry = { date: form.date, item: before?.name ?? name, type: form.type, qty, price };
    const next = buildLedger([...data.entries, { ...entry, id: 0, seq: Number.MAX_SAFE_INTEGER }], data.trades);
    if (next.negative) return fail('That sale is more than you held on that date.', true);
    return { kind: 'item', entry, before, after: next.items[key], profit: next.rows.find((r) => r.entryId === 0)!.profit };
  };
  const draft = evaluate();
  const error = serverError || (draft.kind === 'error' && (tried || draft.stock) ? draft.error : '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (draft.kind === 'error') { setTried(true); return; }
    setBusy(true);
    try {
      if (draft.kind === 'expense') {
        await add('expenses', draft.expense);
        go('expenses', `Expense saved: ${draft.expense.desc}.`);
      } else {
        await add('entries', draft.entry);
        go('item/' + encodeURIComponent(keyOf(draft.entry.item)), `${draft.entry.type === 'buy' ? 'Purchase' : 'Sale'} saved for ${draft.entry.item}.`);
      }
    } catch (err) {
      setServerError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="split" onSubmit={submit} noValidate>
      <div className="panel form">
        <h1 className="h-form">Add entry</h1>
        <fieldset>
          <legend>What happened?</legend>
          <div className="types">
            {TYPES.map((t) => (
              <button type="button" key={t.id} aria-pressed={form.type === t.id}
                onClick={() => { if (t.id === 'trade') go('trade'); else { set({ type: t.id }); setTried(false); } }}>
                {t.label}<span>{t.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {isExpense ? (
          <>
            <Field id="exp-desc" label="What was it for?" maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            <div>
              <div className="label">Category</div>
              <div className="chips">{CATEGORIES.map((c) => <Chip key={c} on={form.category === c} pick={() => set({ category: c })}>{c}</Chip>)}</div>
            </div>
          </>
        ) : (
          <div>
            <Field id="item-name" label="Item name" maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            {L.list.length > 0 && (
              <>
                <div className="hint">Or pick an existing item</div>
                <div className="chips scroll">{L.list.map((it) => <Chip key={it.key} on={it.key === keyOf(form.name)} pick={() => set({ name: it.name })}>{it.name}</Chip>)}</div>
              </>
            )}
          </div>
        )}

        <div className="fields">
          {!isExpense && <Field id="item-qty" label="Quantity" type="number" inputMode="numeric" min="1" step="1" value={form.qty} onChange={(e) => set({ qty: e.target.value })} />}
          <Field id="item-price" label={isExpense ? 'Amount ($)' : form.type === 'buy' ? 'Price paid per unit ($)' : 'Price sold per unit ($)'} type="number" inputMode="decimal" min="0" step="0.01" value={form.price} onChange={(e) => set({ price: e.target.value })} />
          <Field id="item-date" label="Date" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
        {isExpense && (
          <label className="check"><input type="checkbox" checked={form.deductible} onChange={(e) => set({ deductible: e.target.checked })} />I can write this off</label>
        )}

        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save entry'}</button>
          <button type="button" className="btn" onClick={() => go('collection')}>Cancel</button>
        </div>
      </div>
      <aside className="panel" aria-label="Result of this entry">
        <h2 className="h-aside">After you save</h2>
        {draft.kind === 'error'
          ? <p className="lede">{isExpense ? 'Enter a description and amount to see how it affects your profit.' : 'Enter an item and price to see the new totals.'}</p>
          : <Preview draft={draft} data={data} L={L} />}
      </aside>
    </form>
  );
}

function Preview({ draft, data, L }: { draft: Exclude<Draft, { kind: 'error' }> } & Pick<Store, 'data' | 'L'>) {
  let headline: string;
  let rows: [string, string, string][];
  if (draft.kind === 'expense') {
    const x = draft.expense;
    const month = sum(data.expenses.filter((e) => e.date.slice(0, 7) === x.date.slice(0, 7)));
    const net = L.realizedTotal - sum(data.expenses);
    headline = x.deductible ? 'Marked as a write-off.' : 'Not marked as a write-off.';
    rows = [
      [`Expenses in ${monthLabel(x.date)}`, money(month), money(month + x.amount)],
      ['Net profit, all time', signed(net), signed(net - x.amount)],
    ];
  } else {
    const { before: b, after: a } = draft;
    const per = (it?: Item) => (it && it.qty > 0 ? money(it.cost / it.qty) : '—');
    headline = b ? `This entry will combine with ${b.name}.` : `${draft.entry.item} will be added as a new item.`;
    rows = [
      ['Total cost', money(b?.cost ?? 0), money(a.cost)],
      ['Quantity', String(b?.qty ?? 0), String(a.qty)],
      ['Per unit cost', per(b), per(a)],
    ];
  }
  return (
    <>
      <p className="lede gap">{headline}</p>
      <table className="preview">
        <thead><tr><td /><th scope="col">Now</th><th scope="col">After</th></tr></thead>
        <tbody>{rows.map(([label, now, after]) => <tr key={label}><th scope="row">{label}</th><td>{now}</td><td>{after}</td></tr>)}</tbody>
      </table>
      {draft.kind === 'item' && draft.profit !== null && <p className={'sale-profit ' + tone(draft.profit)}>Profit on this sale: {signed(draft.profit)}</p>}
    </>
  );
}
