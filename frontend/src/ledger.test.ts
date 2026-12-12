import { expect, test } from 'vitest';
import type { Entry, Trade } from './api';
import { buildLedger, carryForward, runningTotal } from './ledger';

let seq = 0;
const entry = (date: string, item: string, type: 'buy' | 'sell', qty: number, price: number): Entry => ({ id: ++seq, seq, date, item, type, qty, price });
const trade = (date: string, t: Partial<Trade>): Trade => ({ id: ++seq, seq, date, partner: 'Sam', give: [], get: [], cashGive: 0, cashGet: 0, ...t });

test('averages cost across buys and realizes profit on sale', () => {
  const L = buildLedger([entry('2026-01-01', 'Fox', 'buy', 1, 75), entry('2026-01-02', 'fox ', 'buy', 1, 100), entry('2026-01-03', 'FOX', 'sell', 1, 120)], []);
  expect(L.list).toHaveLength(1);
  expect(L.items.fox).toMatchObject({ qty: 1, cost: 87.5, realized: 32.5, sold: 120 });
});

test('trade carries cost plus cash with no profit', () => {
  const L = buildLedger([entry('2026-01-01', 'Fox', 'buy', 2, 18)], [trade('2026-01-02', { give: [{ name: 'Fox', qty: 1 }], get: [{ name: 'Wyrm', qty: 2 }], cashGive: 30 })]);
  expect(L.items.wyrm).toMatchObject({ qty: 2, cost: 48 });
  expect(L.realizedTotal).toBe(0);
});

test('cash above cost is profit, also when only cash was given', () => {
  const buy = entry('2026-01-01', 'Fox', 'buy', 1, 20);
  const a = buildLedger([buy], [trade('2026-01-02', { give: [{ name: 'Fox', qty: 1 }], get: [{ name: 'Wyrm', qty: 1 }], cashGet: 50 })]);
  expect(a.items.wyrm.cost).toBe(0);
  expect(a.items.fox.realized).toBe(30);
  const b = buildLedger([], [trade('2026-01-02', { get: [{ name: 'Wyrm', qty: 1 }], cashGive: 10, cashGet: 25 })]);
  expect(b.realizedTotal).toBe(15);
  expect(b.rows.at(-1)!.realizedCum).toBe(15);
});

test('an item traded for can be sold the same day, but not before', () => {
  const buy = entry('2026-01-01', 'Fox', 'buy', 1, 20);
  const t = trade('2026-01-02', { give: [{ name: 'Fox', qty: 1 }], get: [{ name: 'Wyrm', qty: 1 }] });
  expect(buildLedger([buy, entry('2026-01-02', 'Wyrm', 'sell', 1, 30)], [t]).negative).toBe(false);
  expect(buildLedger([buy, entry('2026-01-01', 'Wyrm', 'sell', 1, 30)], [t]).negative).toBe(true);
});

test('series helpers', () => {
  const total = runningTotal([{ date: '2026-01-03', v: 5 }, { date: '2026-01-01', v: 2 }]);
  expect(carryForward(total, ['2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03'], 0).map((p) => p.v)).toEqual([0, 2, 2, 7]);
});
