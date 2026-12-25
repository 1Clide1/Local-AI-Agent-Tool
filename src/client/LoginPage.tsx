import { useState, type SyntheticEvent } from 'react';
import { api } from './api.js';
import { toError } from '../shared/errors.js';

/** Shown instead of the app until the right password was given. */
export function LoginPage({ needsCode, onSignedIn }: { needsCode: boolean; onSignedIn: () => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isBusy, setBusy] = useState(false);
  const signIn = (e: SyntheticEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    api.signIn(password, code).then(onSignedIn, (problem: unknown) => setError(toError(problem).message)).finally(() => {
      setBusy(false);
      setCode('');
    });
  };
  return (
    <main className="login">
      <form onSubmit={signIn}>
        <img src="icon.svg" alt="" width="72" height="72" />
        <h1>Local AI Agent</h1>
        <label>
          Password
          <input type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {needsCode && (
          <label>
            Code from your authenticator app
            <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={isBusy}>{isBusy ? 'Checking…' : 'Sign in'}</button>
      </form>
    </main>
  );
}
