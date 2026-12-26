import { useEffect, useState, type SyntheticEvent } from 'react';
import type { Access } from '../shared/types.js';
import { Button, Details, Input, Summary } from './ui/index.js';
import { api } from './api.js';

const MIN_PASSWORD = 12;

/** Password, addresses and code for using the app from other devices. */
export function AccessField({ onError }: { onError: (e: Error) => void }) {
  const [access, setAccess] = useState<Access>();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [next, setNext] = useState('');
  const [host, setHost] = useState('');
  const [secret, setSecret] = useState('');
  const [newCode, setNewCode] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    api.access().then(setAccess, onError);
  }, [onError]);
  if (!access) return null;

  const done = (text: string) => (result: Access) => {
    setAccess(result);
    setNext('');
    setCode('');
    setNote(text);
  };
  const setNewPassword = (e: SyntheticEvent) => {
    e.preventDefault();
    api.setPassword(password, code, next).then((result) => {
      done('Password saved. All other devices were signed out.')(result);
      setPassword('');
    }, onError);
  };
  const setHosts = (hosts: string[]) => {
    api.setHosts(password, code, hosts).then((result) => {
      done('Addresses saved.')(result);
      setHost('');
    }, onError);
  };
  const needsPassword = access.isOn && password === '';
  return (
    <Details className="field stack section" open>
      <Summary><b>Remote access</b> <span className="muted">{access.isOn ? (access.hosts.length ? `on, at ${access.hosts.join(', ')}` : 'password set, no address yet') : 'off, only this computer'}</span></Summary>
      <div className="inside">
        <p className="small muted">
          With Tailscale, a private tunnel, your phone also reaches the app away from home, encrypted, and with the microphone and notifications.
          The steps are in docs/SERVER.md. Without a password, the app only answers on this computer.
        </p>
        {access.isOn && (
          <div className="pair">
            <label>Current password<Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            {access.needsCode && <label>Code<Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></label>}
          </div>
        )}
        <form className="pair" onSubmit={setNewPassword}>
          <label>{access.isOn ? 'New password' : 'Password'}, at least {MIN_PASSWORD} characters<Input type="password" autoComplete="new-password" minLength={MIN_PASSWORD} value={next} onChange={(e) => setNext(e.target.value)} /></label>
          <Button variant="outline" disabled={next.length < MIN_PASSWORD || needsPassword}>{access.isOn ? 'Change password' : 'Set password'}</Button>
        </form>
        {access.isOn && (
          <>
            <form className="pair" onSubmit={(e) => { e.preventDefault(); setHosts([...access.hosts, host]); }}>
              <label>Address of the tunnel<Input type="text" placeholder="my-pc.example.ts.net" value={host} onChange={(e) => setHost(e.target.value)} /></label>
              <Button variant="outline" disabled={!host.trim() || needsPassword}>Allow address</Button>
            </form>
            {access.hosts.map((name) => (
              <p key={name} className="small">{name} <Button variant="outline" className="small" disabled={needsPassword} onClick={() => setHosts(access.hosts.filter((h) => h !== name))}>Remove</Button></p>
            ))}
            {!secret && <Button variant="outline" disabled={needsPassword} onClick={() => api.prepareCode(password, code).then(({ secret: made }) => { setSecret(made); setCode(''); }, onError)}>{access.needsCode ? 'New code for my phone' : 'Also ask for a code from my phone'}</Button>}
            {secret && (
              <form className="pair" onSubmit={(e) => { e.preventDefault(); api.confirmCode(newCode).then((result) => { done('Signing in now also needs the code.')(result); setSecret(''); setNewCode(''); }, onError); }}>
                <label>
                  Add this key to an authenticator app, then type the code that it shows
                  <code className="secret">{secret.match(/.{4}/g)?.join(' ')}</code>
                  <Input inputMode="numeric" maxLength={6} value={newCode} onChange={(e) => setNewCode(e.target.value)} />
                </label>
                <Button variant="outline" disabled={newCode.length !== 6}>Confirm</Button>
              </form>
            )}
            <div className="choices">
              <Button variant="outline" onClick={() => void api.signOutEveryone().catch(onError)}>Sign out everywhere</Button>
              <Button variant="outline" disabled={needsPassword} onClick={() => api.turnOffAccess(password, code).then(done('Remote access is off.'), onError)}>Turn remote access off</Button>
            </div>
          </>
        )}
        {note && <p className="small" role="status">{note}</p>}
      </div>
    </Details>
  );
}
