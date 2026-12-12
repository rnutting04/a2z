import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Field } from '../ui';

export function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await (creating ? api.signup(username, password, code) : api.login(username, password));
      await onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="panel signin" onSubmit={submit}>
      <div className="logo"><span>A2Z</span></div>
      <h1>{creating ? 'Create account' : 'Sign in'}</h1>
      <Field id="username" label="Username" required autoComplete="username" autoCapitalize="none" spellCheck={false}
        minLength={creating ? 3 : 1} maxLength={40} pattern={creating ? '[A-Za-z0-9_.\\-]+' : undefined} title="Letters, numbers, dots, dashes and underscores"
        value={username} onChange={(e) => setUsername(e.target.value)} />
      <Field id="password" label={creating ? 'Password (8 characters or more)' : 'Password'} type="password" required
        minLength={creating ? 8 : 1} maxLength={200} autoComplete={creating ? 'new-password' : 'current-password'}
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {creating && <Field id="code" label="Invite code" required maxLength={200} value={code} onChange={(e) => setCode(e.target.value)} />}
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'One moment…' : creating ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="link" onClick={() => { setCreating(!creating); setError(''); }}>
        {creating ? 'Sign in instead' : 'Create an account'}
      </button>
    </form>
  );
}
