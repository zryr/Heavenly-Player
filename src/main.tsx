import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function renderBootFallback(reason: unknown): void {
  const root = document.getElementById('root');
  if (!root || root.childElementCount > 0) return;

  const message =
    reason instanceof Error
      ? reason.message
      : typeof reason === 'string'
        ? reason
        : 'An unexpected error prevented Heavenly Player from starting.';

  const wrap = document.createElement('div');
  wrap.style.cssText =
    'min-height:100dvh;width:100vw;background:#030712;color:#F8FAFC;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;';

  const card = document.createElement('div');
  card.setAttribute('role', 'alert');
  card.setAttribute('data-testid', 'boot-error-fallback');
  card.style.cssText =
    'max-width:480px;width:100%;background:#0F172A;border:1px solid rgba(251,113,133,0.3);border-radius:16px;padding:24px;box-shadow:0 24px 48px rgba(0,0,0,0.6);';

  const heading = document.createElement('h1');
  heading.textContent = 'Heavenly Player could not start';
  heading.style.cssText = 'margin:0 0 8px 0;font-size:18px;font-weight:600;color:#F8FAFC;';

  const desc = document.createElement('p');
  desc.textContent = message;
  desc.style.cssText =
    'margin:0 0 18px 0;font-size:14px;line-height:1.5;color:#CBD5E1;word-break:break-word;';

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;';

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.textContent = 'Reload player';
  reloadBtn.style.cssText =
    'min-height:40px;padding:0 16px;border-radius:10px;border:none;background:#38BDF8;color:#030712;font-size:14px;font-weight:600;cursor:pointer;';
  reloadBtn.onclick = () => window.location.reload();

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset saved settings';
  resetBtn.style.cssText =
    'min-height:40px;padding:0 16px;border-radius:10px;border:1px solid rgba(186,230,253,0.2);background:#1E293B;color:#E2E8F0;font-size:14px;font-weight:500;cursor:pointer;';
  resetBtn.onclick = () => {
    try {
      window.localStorage.removeItem('hp_prefs_v1');
      window.localStorage.removeItem('hp_files_v1');
      window.localStorage.removeItem('hp_providers_v1');
      window.localStorage.removeItem('hp_recent_folders_v1');
      window.localStorage.removeItem('hp_anime_ep_posters_v1');
    } catch {
      // Ignore storage access errors
    }
    window.location.reload();
  };

  actions.append(reloadBtn, resetBtn);
  card.append(heading, desc, actions);
  wrap.appendChild(card);
  root.replaceChildren(wrap);
}

let mounted = false;
const onBootError = (event: ErrorEvent) => {
  if (!mounted) renderBootFallback(event.error ?? event.message);
};
const onBootRejection = (event: PromiseRejectionEvent) => {
  if (!mounted) renderBootFallback(event.reason);
};

window.addEventListener('error', onBootError);
window.addEventListener('unhandledrejection', onBootRejection);

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Root mount container #root is missing.');
  }
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
  mounted = true;
  window.removeEventListener('error', onBootError);
  window.removeEventListener('unhandledrejection', onBootRejection);
} catch (err) {
  renderBootFallback(err);
}
