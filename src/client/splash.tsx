import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SplashApp } from './SplashApp.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SplashApp />
  </StrictMode>,
);
