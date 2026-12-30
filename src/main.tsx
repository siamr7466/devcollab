import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { captureOAuthCallbackError } from './lib/oauthCallback';
import App from './App.tsx';
import './index.css';

captureOAuthCallbackError();

// Remove a bare trailing '#' left in the address bar after OAuth redirects.
const cleanEmptyHash = () => {
  if (window.location.href.endsWith('#')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
};
cleanEmptyHash();
window.addEventListener('hashchange', cleanEmptyHash);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
