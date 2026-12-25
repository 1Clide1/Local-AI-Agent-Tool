import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { reportClosing } from './api.js';
import { countMinutes } from './usageTime.js';
import { watchInstall } from './install.js';
import { applySavedTheme } from './theme.js';
import { must } from '../shared/must.js';

applySavedTheme();
watchInstall();
countMinutes();
reportClosing();
createRoot(must(document.getElementById('root'), 'root element')).render(<App />);
