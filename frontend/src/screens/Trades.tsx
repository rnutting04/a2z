import { useState } from 'react';
import type { NewTrade } from '../api';
import type { Store } from '../App';
import { clean, dateLabel, isZero, keyOf, money, signed, today, tone } from '../format';
import { buildLedger, tradeCarry, type Ledger, type Row } from '../ledger';
import { Field } from '../ui';

function carryText(units: number, per: number, pool: number) {
  if (units === 0) return 'No items come in, so nothing is added to your collection.';
  return units === 1
    ? `The item you get enters your collection at ${money(per)}.`
    : `Items you get enter your collection at ${money(per)} each (${money(pool)} total).`;
}
function carryProfitText(profit: number) {
  if (isZero(profit)) return 'No profit or loss is recorded on a trade. Your cost carries over.';
  return (profit > 0 ? 'Cash profit recorded: ' : 'Loss recorded: ') + signed(profit);
}

function Side({ label, cls, rows, verb, cash }: { label: string; cls: string; rows: Row[]; verb: string; cash: number }) {
  return (
    <div className="side">
      <div className="side-head"><span className={cls}>{label}</span><span className="bold">{money(rows.reduce((a, r) => a + r.total, cash))}</span></div>
      {rows.map((r) => <div className="side-line" key={r.id}><span>{r.qty} × {r.name}</span><span>{verb} {money(r.total)}</span></div>)}
      {cash > 0 && <div className="side-line"><span>Cash</span><span>{money(cash)}</span></div>}
    </div>
  );
}

export function Trades({ store: { data, L, go, remove } }: { store: Store }) {
  const list = [...data.trades].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq);
  return (
    <div className="stack">
      <div className="spread end">
        <div>
          <h1>Trades</h1>
          <p className="lede">Items you get take on the cost of what you gave up.</p>
        </div>
        <button className="btn primary" onClick={() => go('trade')}>New trade</button>
      </div>
      {list.map((t) => {
        const rows = L.rows.filter((r) => r.tradeId === t.id);
        const ins = rows.filter((r) => r.type === 'tradein');
        const pool = ins.reduce((a, r) => a + r.total, 0);
        const units = ins.reduce((a, r) => a + r.qty, 0);
        const profit = rows.reduce((a, r) => a + (r.profit ?? 0), 0);
        return (
          <article className="panel trade" key={t.id}>
            <div className="spread">
              <div>
                <h2 className="h-trade">Trade with {t.partner}</h2>
                <div className="cell-sub13">{dateLabel(t.date)}</div>
              </div>
              <button className="delete" aria-label={`Delete trade with ${t.partner}`} onClick={() => remove('trades', t.id, `the trade with ${t.partner}`)}>Delete</button>
            </div>
            <div className="sides">
              <Side label="You gave" cls="give" rows={rows.filter((r) => r.type === 'tradeout')} verb="cost" cash={t.cashGive} />
              <Side label="You got" cls="get" rows={ins} verb="enters at" cash={t.cashGet} />
            </div>
            <div>
              <div className="bold">{carryText(units, units ? pool / units : 0, pool)}</div>
              <div className={'trade-profit ' + tone(profit, 'muted')}>{carryProfitText(profit)}</div>
            </div>
          </article>
        );
      })}
      {list.length === 0 && <p className="empty dashed">No trades here yet.</p>}
    </div>
  );
}

interface DraftLine { name: string; qty: string }
const BLANK = { partner: '', give: [] as DraftLine[], get: [] as DraftLine[], cashGive: '', cashGet: '', getName: '', getQty: '1' };
const okQty = (q: string) => Number.isInteger(Number(q)) && Number(q) > 0;
const cents = (s: string) => Math.round(Number(s) * 100) / 100;

function evaluate(d: typeof BLANK, L: Ledger, data: Store['data']) {
  const cashGive = cents(d.cashGive);
  const cashGet = cents(d.cashGet);
  const basis = d.give.reduce((a, g) => {
    const it = L.items[keyOf(g.name)];
    return it?.qty > 0 && okQty(g.qty) ? a + (it.cost / it.qty) * Math.min(Number(g.qty), it.qty) : a;
  }, 0);
  const units = d.get.reduce((a, g) => a + (okQty(g.qty) ? Number(g.qty) : 0), 0);
  const trade: NewTrade = {
    partner: clean(d.partner) || 'Unnamed partner', date: today(),
    cashGive: Math.max(0, cashGive || 0), cashGet: Math.max(0, cashGet || 0),
    give: d.give.map((g) => ({ name: g.name, qty: Number(g.qty) })),
    get: d.get.map((g) => ({ name: g.name, qty: Number(g.qty) })),
  };
  const problem = () => {
    if ([...d.give, ...d.get].some((g) => !okQty(g.qty))) return 'Each item needs a quantity of 1 or more.';
    for (const g of d.give) {
      const held = L.items[keyOf(g.name)]?.qty ?? 0;
      if (Number(g.qty) > held) return `You only have ${held} of ${g.name}.`;
    }
    if (!(cashGive >= 0) || !(cashGet >= 0)) return 'Cash amounts can’t be negative.';
    if (clean(d.getName)) return `Select Add item to include ${clean(d.getName)} in the trade.`;
    if (!d.give.length && cashGive === 0) return 'Add at least one item or some cash to what you give.';
    if (!d.get.length && cashGet === 0) return 'Add at least one item or some cash to what you get.';
    if (!d.give.length && !d.get.length) return 'A trade needs at least one item.';
    if (buildLedger(data.entries, [...data.trades, { ...trade, id: 0, seq: Number.MAX_SAFE_INTEGER }]).negative) return 'You don’t hold enough of an item you’re giving.';
    return '';
  };
  return { trade, basis, units, ...tradeCarry(basis, trade.cashGive, trade.cashGet, units), error: problem() };
}

export function NewTradeScreen({ store: { data, L, go, add } }: { store: Store }) {
  const [d, setDraft] = useState(BLANK);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const set = (patch: Partial<typeof BLANK>) => { setDraft({ ...d, ...patch }); setServerError(''); };
  const ev = evaluate(d, L, data);
  const error = serverError || (tried ? ev.error : '');

  const addGet = () => {
    const name = clean(d.getName);
    if (name) set({ get: [...d.get, { name: L.items[keyOf(name)]?.name ?? name, qty: d.getQty || '1' }], getName: '', getQty: '1' });
  };
  const save = async () => {
    if (ev.error) { setTried(true); return; }
    setBusy(true);
    try {
      await add('trades', ev.trade);
      go('trades', `Trade with ${ev.trade.partner} saved. Your collection is updated.`);
    } catch (err) {
      setServerError((err as Error).message);
      setBusy(false);
    }
  };
  const lines = (side: 'give' | 'get', note: (name: string) => string) => d[side].map((g, i) => (
    <div className="line" key={i}>
      <div className="line-head">
        <div><div className="bold">{g.name}</div><div className="cell-sub">{note(g.name)}</div></div>
        <button type="button" className="btn ghost" aria-label={`Remove ${g.name}`} onClick={() => set({ [side]: d[side].filter((_, k) => k !== i) })}>Remove</button>
      </div>
      <div className="qty"><Field small id={`${side}-qty-${i}`} label="Quantity" type="number" inputMode="numeric" min="1" step="1" value={g.qty}
        onChange={(e) => set({ [side]: d[side].map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)) })} /></div>
    </div>
  ));
  const options = L.list.filter((it) => it.qty > 0 && !d.give.some((g) => keyOf(g.name) === it.key));

  return (
    <div className="stack">
      <div>
        <button className="link" onClick={() => go('trades')}>Back to trades</button>
        <h1>New trade</h1>
        <p className="lede">Put what you give on one side and what you get on the other. Cash can go on either side. Saving moves the items out of and into your collection.</p>
      </div>
      <div className="partner"><Field id="trade-partner" label="Trading with" maxLength={120} value={d.partner} onChange={(e) => set({ partner: e.target.value })} /></div>

      <div className="composer">
        <section className="panel" aria-label="You give">
          <div className="side-title"><h2 className="give">You give</h2><span>{money(ev.basis + ev.trade.cashGive)}</span></div>
          <p className="side-note">Your cost for everything you give up, including cash</p>
          {options.length > 0 && (
            <div>
              <div className="label">Add from your collection</div>
              <div className="chips scroll">
                {options.map((it) => <button type="button" className="chip" key={it.key} onClick={() => set({ give: [...d.give, { name: it.name, qty: '1' }] })}>+ {it.name}</button>)}
              </div>
            </div>
          )}
          {lines('give', (name) => {
            const it = L.items[keyOf(name)];
            return `You have ${it?.qty ?? 0} · cost ${it?.qty > 0 ? money(it.cost / it.qty) : '—'} each`;
          })}
          <Field id="cash-give" label="Cash you add ($)" type="number" inputMode="decimal" min="0" step="0.01" value={d.cashGive} onChange={(e) => set({ cashGive: e.target.value })} />
        </section>

        <section className="panel" aria-label="You get">
          <div className="side-title"><h2 className="get">You get</h2><span>{money(ev.pool + ev.trade.cashGet)}</span></div>
          <p className="side-note">The cost these items enter your collection at, plus any cash</p>
          <div className="get-form" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) addGet(); }}>
            <div className="full"><Field small id="get-name" label="Item you get" maxLength={120} value={d.getName} onChange={(e) => set({ getName: e.target.value })} /></div>
            <Field small id="get-qty" label="Quantity" type="number" inputMode="numeric" min="1" step="1" value={d.getQty} onChange={(e) => set({ getQty: e.target.value })} />
            <button type="button" className="btn" onClick={addGet}>Add item</button>
          </div>
          {lines('get', (name) => {
            const existing = L.items[keyOf(name)];
            return `Enters at ${money(ev.per)}${ev.units > 0 ? ' each' : ''} · ${existing ? 'combines with ' + existing.name : 'new item'}`;
          })}
          <Field id="cash-get" label="Cash you receive ($)" type="number" inputMode="decimal" min="0" step="0.01" value={d.cashGet} onChange={(e) => set({ cashGet: e.target.value })} />
        </section>
      </div>

      <section className="panel spread" aria-label="Trade summary">
        <div>
          <div className="summary">{carryText(ev.units, ev.per, ev.pool)}</div>
          <div className={'summary-sub ' + tone(ev.profit, 'muted')}>{carryProfitText(ev.profit)}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => go('trades')}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save trade'}</button>
        </div>
        {error && <p role="alert" className="error full-row">{error}</p>}
      </section>
    </div>
  );
}
