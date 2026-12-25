import { useCallback, useEffect, useState } from 'react';
import { App } from './App.js';
import { LoginPage } from './LoginPage.js';
import { SIGNED_OUT, api } from './api.js';

/** The app, or the login if there is a password and nobody is signed in here. */
export function Root() {
  const [login, setLogin] = useState<{ isSignedIn: boolean; needsCode: boolean }>();
  const look = useCallback(() => {
    // An app that is off shows its own page.
    api.loginState().then(setLogin, () => setLogin({ isSignedIn: true, needsCode: false }));
  }, []);
  useEffect(() => {
    look();
    addEventListener(SIGNED_OUT, look);
    return () => removeEventListener(SIGNED_OUT, look);
  }, [look]);
  if (!login) return null;
  return login.isSignedIn ? <App /> : <LoginPage needsCode={login.needsCode} onSignedIn={look} />;
}
