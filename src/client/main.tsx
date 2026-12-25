import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { watchInstall } from './install.js';
import { applySavedTheme } from './theme.js';

applySavedTheme();
watchInstall();
createRoot(document.getElementById('root')!).render(<App />);
