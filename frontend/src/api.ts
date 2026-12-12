export type EntryType = 'buy' | 'sell';
export interface NewEntry { date: string; item: string; type: EntryType; qty: number; price: number }
export interface Entry extends NewEntry { id: number; seq: number }
export interface Line { name: string; qty: number }
export interface NewTrade { date: string; partner: string; give: Line[]; get: Line[]; cashGive: number; cashGet: number }
export interface Trade extends NewTrade { id: number; seq: number }
export interface NewExpense { date: string; desc: string; category: string; amount: number; deductible: boolean }
export interface Expense extends NewExpense { id: number }
export interface Data { username: string; entries: Entry[]; trades: Trade[]; expenses: Expense[] }
export type Kind = 'entries' | 'trades' | 'expenses';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new ApiError(res.status, typeof detail === 'string' ? detail : 'That didn’t save. Check the values and try again.');
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  login: (username: string, password: string) => call<void>('POST', '/login', { username, password }),
  signup: (username: string, password: string, code: string) => call<void>('POST', '/signup', { username, password, code }),
  logout: () => call<void>('POST', '/logout'),
  data: () => call<Data>('GET', '/data'),
  add: (kind: Kind, body: NewEntry | NewTrade | NewExpense) => call<Data>('POST', '/' + kind, body),
  remove: (kind: Kind, id: number) => call<Data>('DELETE', `/${kind}/${id}`),
};
