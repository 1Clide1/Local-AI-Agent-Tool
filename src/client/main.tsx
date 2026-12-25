import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { applySavedTheme } from './theme.js';

applySavedTheme();
createRoot(document.getElementById('root')!).render(<App />);
