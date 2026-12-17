import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { loadTeams } from './data/ncaaTeams.js';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Installable + offline: register the service worker in production builds
// only (in dev it would cache Vite's live files). Once it is active, load the
// team data once so it is cached for offline game setup even when the app
// opens straight into a saved game.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => loadTeams())
      .catch(() => {
        // offline support is a bonus; the app works without it
      });
  });
}
