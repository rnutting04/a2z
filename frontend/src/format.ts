const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const isoOf = (d: Date) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const today = () => isoOf(new Date());
export function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoOf(new Date(y, m - 1, d + n));
}
/** Every day from `from` to `to`, capped at about 50 years. */
export function daysList(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 18300; d = addDays(d, 1)) out.push(d);
  return out;
}
export function shortDate(iso: string) {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
}
export const dateLabel = (iso: string) => `${shortDate(iso)}, ${Number(iso.slice(0, 4))}`;
export const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

export const isZero = (n: number) => Math.abs(n) < 0.005;
export function money(n: number) {
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n <= -0.005 ? '−' : '') + '$' + abs;
}
export function moneyShort(n: number) {
  const a = Math.abs(n);
  const s = a >= 1000 ? (a / 1000).toFixed(a % 1000 === 0 ? 0 : 1) + 'k' : String(Math.round(a * 100) / 100);
  return (n < 0 ? '−' : '') + '$' + s;
}
export const signed = (n: number) => (isZero(n) ? '$0.00' : (n > 0 ? '+' : '') + money(n));
/** CSS class for a profit figure. */
export const tone = (n: number, zero = '') => (isZero(n) ? zero : n > 0 ? 'up' : 'down');
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const units = (n: number) => plural(n, 'unit');
export const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
export const keyOf = (name: string) => clean(name).toLowerCase();
