import { useCallback, useEffect, useState } from 'react';
import { App } from './App.js';
import { LoginPage } from './LoginPage.js';
import { SIGNED_OUT, api, type LoginState } from './api.js';
import { toError } from '../shared/errors.js';

/** The key from a scanned QR code. It leaves the address at once, so that it is in no history and no bookmark. */
function takeKey(): string | undefined {
  const key = /^#key=([\w-]+)$/.exec(location.hash)?.[1];
  if (key) history.replaceState(null, '', location.pathname);
  return key;
}

/** The app, or the login if nobody is signed in here. */
export function Root() {
  const [login, setLogin] = useState<LoginState>();
  const [problem, setProblem] = useState('');
  const look = useCallback(() => {
    // An app that is off shows its own page.
    api.loginState().then(setLogin, () => setLogin({ isSignedIn: true, needsCode: false, hasPassword: false }));
  }, []);
  useEffect(() => {
    const key = takeKey();
    if (key) api.signInWithKey(key).catch((error: unknown) => setProblem(toError(error).message)).finally(look);
    else look();
    addEventListener(SIGNED_OUT, look);
    return () => removeEventListener(SIGNED_OUT, look);
  }, [look]);
  if (!login) return null;
  return login.isSignedIn ? <App /> : <LoginPage login={login} problem={problem} onSignedIn={look} />;
}
