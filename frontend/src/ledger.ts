import type { Entry, Trade } from './api';
import { clean, keyOf } from './format';

export interface Item {
  key: string; name: string; qty: number; cost: number;
  realized: number; outs: number; sold: number; count: number; last: string;
}
export type RowType = 'buy' | 'sell' | 'tradein' | 'tradeout';
export interface Row {
  id: string; date: string; type: RowType; key: string; name: string; qty: number; price: number;
  total: number; profit: number | null; avgAfter: number; qtyAfter: number; itemCost: number;
  portCost: number; realizedCum: number; entryId?: number; tradeId?: number;
}
export interface Ledger {
  rows: Row[]; items: Record<string, Item>; list: Item[];
  negative: boolean; realizedTotal: number;
}

/**
 * Trades carry cost over: the items you get enter at the average cost of what you
 * give up, plus cash you add, minus cash you receive (split evenly per unit received).
 * Profit is only recorded when the cash you receive is more than that cost, or when
 * no items come in at all.
 */
export function tradeCarry(basis: number, cashGive: number, cashGet: number, unitsIn: number) {
  let pool = basis + cashGive - cashGet;
  let profit = 0;
  if (unitsIn === 0 || pool < 0) { profit = -pool; pool = 0; }
  return { pool, profit, per: unitsIn > 0 ? pool / unitsIn : 0 };
}

/** Replays every entry and trade in order using average cost. */
export function buildLedger(entries: Entry[], trades: Trade[]): Ledger {
  type Ev = { date: string; seq: number; entry?: Entry; trade?: Trade };
  const events: Ev[] = [
    ...entries.map((entry) => ({ date: entry.date, seq: entry.seq, entry })),
    ...trades.map((trade) => ({ date: trade.date, seq: trade.seq, trade })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);

  const items: Record<string, Item> = Object.create(null);
  const rows: Row[] = [];
  let negative = false;
  let portCost = 0;
  let realizedCum = 0;

  const itemOf = (name: string, date: string) => {
    const key = keyOf(name);
    return (items[key] ??= { key, name: clean(name), qty: 0, cost: 0, realized: 0, outs: 0, sold: 0, count: 0, last: date });
  };
  const takeOut = (it: Item, qty: number) => {
    const avg = it.qty > 0 ? it.cost / it.qty : 0;
    if (qty > it.qty) negative = true;
    it.qty -= qty;
    it.cost -= avg * qty;
    if (it.qty <= 0) { it.qty = 0; it.cost = 0; }
    return avg;
  };
  const putIn = (it: Item, qty: number, price: number) => { it.qty += qty; it.cost += qty * price; };
  const realize = (it: Item, profit: number) => { it.realized += profit; it.outs += 1; realizedCum += profit; };
  const push = (it: Item, before: number, row: Pick<Row, 'id' | 'date' | 'type' | 'qty' | 'price' | 'profit' | 'entryId' | 'tradeId'>) => {
    portCost += it.cost - before;
    it.count += 1;
    it.last = row.date;
    rows.push({
      ...row, key: it.key, name: it.name, total: row.qty * row.price,
      avgAfter: it.qty > 0 ? it.cost / it.qty : 0, qtyAfter: it.qty, itemCost: it.cost, portCost, realizedCum,
    });
  };

  for (const { date, entry: e, trade: t } of events) {
    if (e) {
      const it = itemOf(e.item, date);
      const before = it.cost;
      let profit: number | null = null;
      if (e.type === 'buy') putIn(it, e.qty, e.price);
      else {
        profit = (e.price - takeOut(it, e.qty)) * e.qty;
        it.sold += e.qty * e.price;
        realize(it, profit);
      }
      push(it, before, { id: 'e' + e.id, date, type: e.type, qty: e.qty, price: e.price, profit, entryId: e.id });
    }
    if (t) {
      const start = rows.length;
      let basis = 0;
      t.give.forEach((g, i) => {
        const it = itemOf(g.name, date);
        const before = it.cost;
        const avg = takeOut(it, g.qty);
        basis += avg * g.qty;
        push(it, before, { id: `t${t.id}-out${i}`, date, type: 'tradeout', qty: g.qty, price: avg, profit: null, tradeId: t.id });
      });
      const carry = tradeCarry(basis, t.cashGive, t.cashGet, t.get.reduce((a, g) => a + g.qty, 0));
      t.get.forEach((g, i) => {
        const it = itemOf(g.name, date);
        const before = it.cost;
        putIn(it, g.qty, carry.per);
        push(it, before, { id: `t${t.id}-in${i}`, date, type: 'tradein', qty: g.qty, price: carry.per, profit: null, tradeId: t.id });
      });
      // Cash profit on a trade is shown against its first line.
      if (Math.abs(carry.profit) > 0.004 && rows.length > start) {
        const first = rows[start];
        first.profit = carry.profit;
        realize(items[first.key], carry.profit);
        for (let i = start; i < rows.length; i++) rows[i].realizedCum = realizedCum;
      }
    }
  }
  const list = Object.values(items).sort((a, b) => a.name.localeCompare(b.name));
  return { rows, items, list, negative, realizedTotal: realizedCum };
}

export interface Point<V = number> { date: string; v: V }
/** Value on each day, carrying the last event forward. `events` must be date-sorted. */
export function carryForward<V>(events: Point<V>[], days: string[], start: V): Point<V>[] {
  let i = 0;
  let v = start;
  return days.map((date) => {
    while (i < events.length && events[i].date <= date) v = events[i++].v;
    return { date, v };
  });
}
/** Turns dated changes into running totals. */
export function runningTotal(changes: Point[]): Point[] {
  let sum = 0;
  return [...changes].sort((a, b) => a.date.localeCompare(b.date)).map((c) => ({ date: c.date, v: (sum += c.v) }));
}
