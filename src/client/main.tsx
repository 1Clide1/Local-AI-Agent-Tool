import { createRoot } from 'react-dom/client';
import { Root } from './Root.js';
import { ChakraProvider } from '@chakra-ui/react';
import { system } from './ui/system.js';
import { reportClosing } from './api.js';
import { countMinutes } from './usageTime.js';
import { watchInstall } from './install.js';
import { prepareSound } from './notifications.js';
import { applySavedTheme } from './theme.js';
import { must } from '../shared/must.js';

applySavedTheme();
watchInstall();
prepareSound();
countMinutes();
reportClosing();
createRoot(must(document.getElementById('root'), 'root element')).render(<ChakraProvider value={system}><Root /></ChakraProvider>);
