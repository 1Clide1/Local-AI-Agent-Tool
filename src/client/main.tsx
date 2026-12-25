import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { reportClosing } from './api.js';
import { countMinutes } from './usageTime.js';
import { watchInstall } from './install.js';
import { applySavedTheme } from './theme.js';

applySavedTheme();
watchInstall();
countMinutes();
reportClosing();
createRoot(document.getElementById('root')!).render(<App />);
