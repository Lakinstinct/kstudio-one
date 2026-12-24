import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot } from '@kstudio/app';
import './index.css';
import '@kstudio/ui/styles.css';
import { webPlatform } from './platform';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <AppRoot variant="web" platform={webPlatform} />
  </StrictMode>,
);
