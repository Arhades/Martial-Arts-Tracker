import { dbApi } from './db.js';
import { loadAll, onSave, shouldRemindBackup, state } from './state.js';
import { renderLogView } from './views/log-view.js';
import { renderProgressView } from './views/progress-view.js';
import { openSettingsModal } from './views/settings-modal.js';
import { renderTechniquesView } from './views/techniques-view.js';

const mainEl = document.getElementById('app-main');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');
const headerTitle = document.getElementById('header-title');
const saveIndicator = document.getElementById('save-indicator');
const backupDot = document.getElementById('backup-dot');
const themeMeta = document.getElementById('meta-theme-color');

const TAB_TITLES = {
  log: 'MatLog',
  techniques: 'Techniques',
  progress: 'Progress'
};

let saveTimer = null;

function applyTheme() {
  const theme = state.meta.theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'light' ? '#f4f6f9' : '#0c0d10');
  }
}

function updateBackupDot() {
  if (!backupDot) return;
  backupDot.classList.toggle('hidden', !shouldRemindBackup());
}

function showSavedFlash() {
  if (!saveIndicator) return;
  saveIndicator.textContent = 'Saved locally';
  saveIndicator.classList.add('is-saved');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveIndicator.textContent = 'Local';
    saveIndicator.classList.remove('is-saved');
  }, 1800);
}

function toast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' is-error' : ''}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, isError ? 3400 : 2200);
}

function setModal(html, bindFn) {
  modalRoot.innerHTML = html;
  document.body.style.overflow = 'hidden';
  if (typeof bindFn === 'function') bindFn(modalRoot);
}

function closeModal() {
  modalRoot.innerHTML = '';
  document.body.style.overflow = '';
}

function rerenderActiveTab() {
  const tab = state.ui.activeTab;
  headerTitle.textContent = TAB_TITLES[tab] || 'MatLog';

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  if (tab === 'log') renderLogView(mainEl, ctx);
  else if (tab === 'techniques') renderTechniquesView(mainEl, ctx);
  else if (tab === 'progress') renderProgressView(mainEl, ctx);
}

const ctx = {
  toast,
  setModal,
  closeModal,
  applyTheme,
  updateBackupDot,
  rerenderActiveTab
};

function bindShellEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.tab;
      if (state.ui.activeTab === next) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      state.ui.activeTab = next;
      closeModal();
      rerenderActiveTab();
      window.scrollTo({ top: 0 });
    });
  });

  document.getElementById('btn-settings')?.addEventListener('click', () => {
    openSettingsModal(ctx);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalRoot.innerHTML) {
      closeModal();
    }
  });
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
  }
}

async function init() {
  try {
    onSave(showSavedFlash);
    await dbApi.openDB();
    await dbApi.seedIfEmpty();
    await loadAll();
    applyTheme();
    updateBackupDot();
    bindShellEvents();
    rerenderActiveTab();
    registerServiceWorker();
  } catch (err) {
    console.error('MatLog failed to initialize:', err);
    const card = document.createElement('div');
    card.className = 'card';
    const title = document.createElement('div');
    title.className = 'alert-title';
    title.style.color = 'var(--bad)';
    title.textContent = 'Failed to open local storage';
    const hint = document.createElement('p');
    hint.className = 'small muted';
    hint.textContent = 'Please allow IndexedDB in your browser settings and reload.';
    const detail = document.createElement('p');
    detail.className = 'xs subtle';
    detail.style.fontFamily = 'var(--font-mono)';
    detail.style.wordBreak = 'break-word';
    detail.textContent = err?.message || String(err);
    card.append(title, hint, detail);
    mainEl.replaceChildren(card);
  }
}

init();
