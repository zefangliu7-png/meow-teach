import { desktop, updateSession } from './services/gateway';
import { clearLegacySettings } from './services/storage';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {
      // Ignore registration error in restricted environments
    });
  });
}

clearLegacySettings();
if (desktop) {
  for (const key of ['meowteach_accounts_v1','meowteach_current_user_v1','meowteach_session_v1']) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
  await updateSession('session').catch(() => null);
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
