import { createRoot } from 'react-dom/client';
import { Root } from './Root.js';
import { isIos } from './device.js';
import { reportClosing } from './api.js';
import { countMinutes } from './usageTime.js';
import { watchInstall } from './install.js';
import { prepareSound } from './notifications.js';
import { applySavedTheme } from './theme.js';
import { must } from '../shared/must.js';

applySavedTheme();
// iPhones and iPads get the look of their own system.
if (isIos()) document.documentElement.classList.add('apple');
watchInstall();
prepareSound();
countMinutes();
reportClosing();
createRoot(must(document.getElementById('root'), 'root element')).render(<Root />);
