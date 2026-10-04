import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ScreenBoundary } from './components/error-boundary.tsx';
import { ToastProvider } from './components/toast.tsx';
import { applyTheme, readTheme } from './lib/theme.ts';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}
applyTheme(readTheme());
createRoot(root).render(
  <StrictMode>
    <ScreenBoundary>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ScreenBoundary>
  </StrictMode>,
);
