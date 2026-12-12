import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, type Data, type Kind, type NewEntry, type NewExpense, type NewTrade } from './api';
import { buildLedger, type Ledger } from './ledger';
import { AddEntry } from './screens/AddEntry';
import { Collection } from './screens/Collection';
import { Expenses } from './screens/Expenses';
import { ItemScreen } from './screens/Item';
import { Report } from './screens/Report';
import { SignIn } from './screens/SignIn';
import { NewTradeScreen, Trades } from './screens/Trades';

export interface Store {
  data: Data;
  L: Ledger;
  go: (path: string, toast?: string) => void;
  /** Throws ApiError with a readable message when the save is refused. */
  add: (kind: Kind, body: NewEntry | NewTrade | NewExpense) => Promise<void>;
  remove: (kind: Kind, id: number, what: string) => Promise<void>;
}

const NAV = [['collection', 'Collection'], ['trades', 'Trades'], ['expenses', 'Expenses'], ['report', 'Report']] as const;

function parseHash() {
  const [screen, arg = ''] = window.location.hash.replace(/^#\/?/, '').split('/');
  let decoded = '';
  try { decoded = decodeURIComponent(arg); } catch { /* malformed link: ignore the argument */ }
  return { screen: screen || 'collection', arg: decoded };
}

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [status, setStatus] = useState<'loading' | 'out' | 'in' | 'error'>('loading');
  const [error, setError] = useState('');
  const [route, setRoute] = useState(parseHash);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.data());
      setStatus('in');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setStatus('out');
      else { setError((e as Error).message); setStatus('error'); }
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onHash = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const L = useMemo(() => buildLedger(data?.entries ?? [], data?.trades ?? []), [data]);

  if (status === 'loading') return <p className="splash">Loading…</p>;
  if (status === 'error') {
    return <div className="splash"><p role="alert">{error}</p><button className="btn primary" onClick={() => { setStatus('loading'); void load(); }}>Try again</button></div>;
  }
  if (status === 'out' || !data) return <SignIn onDone={load} />;

  const signedOut = () => { setData(null); setToast(null); setStatus('out'); };
  const run = async (action: Promise<Data>) => {
    try { setData(await action); } catch (e) {
      if (e instanceof ApiError && e.status === 401) signedOut();
      throw e;
    }
  };
  const store: Store = {
    data, L,
    go: (path, text) => { setToast(text ? { text } : null); window.location.hash = '/' + path; },
    add: (kind, body) => run(api.add(kind, body)),
    remove: async (kind, id, what) => {
      if (!window.confirm(`Delete ${what}? This can’t be undone.`)) return;
      try {
        await run(api.remove(kind, id));
        setToast({ text: `Deleted ${what}.` });
      } catch (e) { setToast({ text: (e as Error).message, bad: true }); }
      window.scrollTo(0, 0);
    },
  };

  const { screen, arg } = route;
  const active = screen === 'item' ? 'collection' : screen === 'trade' ? 'trades' : screen;
  // Keys remount a screen when its argument changes, so forms start fresh.
  const body = () => {
    switch (screen) {
      case 'item': return L.items[arg] ? <ItemScreen key={arg} store={store} item={L.items[arg]} /> : <Collection store={store} />;
      case 'add': return <AddEntry key={arg} store={store} kind="buy" name={arg} />;
      case 'add-expense': return <AddEntry key="expense" store={store} kind="expense" name="" />;
      case 'trades': return <Trades store={store} />;
      case 'trade': return <NewTradeScreen store={store} />;
      case 'expenses': return <Expenses store={store} />;
      case 'report': return <Report key={arg} store={store} item={arg} />;
      default: return <Collection store={store} />;
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          <button className="logo" aria-label="A2Z, go to collection" onClick={() => store.go('collection')}><span>A2Z</span></button>
          <nav aria-label="Main">
            {NAV.map(([id, label]) => (
              <button key={id} aria-current={active === id ? 'page' : undefined} onClick={() => store.go(id)}>{label}</button>
            ))}
          </nav>
          <button className="btn primary add" onClick={() => store.go('add')}>Add entry</button>
        </div>
      </header>
      <main>
        {toast && <div role={toast.bad ? 'alert' : 'status'} className={toast.bad ? 'error' : 'toast'}>{toast.text}</div>}
        {body()}
        <p className="account">
          Signed in as {data.username}
          <button className="link" onClick={() => api.logout().then(signedOut, (e: Error) => setToast({ text: e.message, bad: true }))}>Sign out</button>
        </p>
      </main>
    </>
  );
}
