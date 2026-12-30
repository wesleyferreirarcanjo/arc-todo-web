/// <reference types="vite-plugin-pwa/client" />
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { Button } from 'arc-frontend/react';
import App from './App';
import { ManualReviewPage } from './components/ManualReviewPage';
import { getTheme } from './lib/storage/appStorage';
import './index.css';

document.documentElement.dataset.theme = getTheme();

const reviewTask = new URLSearchParams(location.search).get('reviewTask');
if (reviewTask === null) registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {reviewTask !== null ? <ManualReviewPage taskId={reviewTask} /> : new URLSearchParams(location.search).has('qaException') ? (
      <main className="login-page">
        <div className="login-stage">
          <div className="login-card">
            <h1>Human check</h1>
            <Button variant="primary" data-arc-human-check="">
              Open in extension
            </Button>
            <p className="subtitle">If the panel stays closed, open Arc Todo from your browser toolbar.</p>
            <a href="/">Return to Arc Todo</a>
          </div>
        </div>
      </main>
    ) : <App />}
  </StrictMode>,
);
