import { dbApi } from '../db.js';
import {
  deleteCategory,
  loadAll,
  reorderCategory,
  reorderDiscipline,
  saveCategory,
  saveDiscipline,
  setTheme,
  shouldRemindBackup,
  state
} from '../state.js';
import { copyTextToClipboard, formatWikiForAI } from '../utils/ai-export.js';
import { exportBackup, importBackupWithSafety, validateImportPayload } from '../utils/backup.js';
import { formatShortDate } from '../utils/dates.js';
import { icons } from '../utils/icons.js';
import { escapeHtml } from '../utils/markdown.js';

const PALETTE = ['#60a5fa', '#a78bfa', '#f59e0b', '#f43f5e', '#34d399', '#38bdf8', '#fb7185', '#a3e635'];

let settingsTab = 'backup'; // 'backup' | 'disciplines' | 'categories'
let editingDisc = null;
let pendingImport = null;

export function openSettingsModal(ctx) {
  pendingImport = null;
  editingDisc = null;
  renderSettings(ctx);
}

function renderSettings(ctx) {
  const remind = shouldRemindBackup();
  const lastExport = state.meta.last_export_at
    ? `${formatShortDate(state.meta.last_export_at.slice(0, 10))} (${state.meta.sessions_since_export || 0} sessions since)`
    : 'Never exported';

  const tabBar = `
    <div class="segmented" style="width:100%;display:grid;grid-template-columns:repeat(3,1fr)">
      <button type="button" class="${settingsTab === 'backup' ? 'is-active' : ''}" data-set-tab="backup">Data</button>
      <button type="button" class="${settingsTab === 'disciplines' ? 'is-active' : ''}" data-set-tab="disciplines">Disciplines</button>
      <button type="button" class="${settingsTab === 'categories' ? 'is-active' : ''}" data-set-tab="categories">Categories</button>
    </div>
  `;

  let content = '';
  if (settingsTab === 'backup') {
    content = renderBackupSection(remind, lastExport);
  } else if (settingsTab === 'disciplines') {
    content = editingDisc ? renderDisciplineEditor() : renderDisciplinesList();
  } else {
    content = renderCategoriesList();
  }

  const html = `
    <div class="modal-backdrop" data-modal-close="backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Settings and backup">
        <div class="sheet-header">
          <h2 class="sheet-title">Settings &amp; Backup</h2>
          <button type="button" class="icon-btn" style="width:38px;height:38px" data-set-action="close" aria-label="Close">${icons.x(18)}</button>
        </div>
        <div class="sheet-body">
          ${tabBar}
          ${content}
        </div>
      </div>
    </div>
  `;

  ctx.setModal(html, (modalRoot) => bindSettingsEvents(modalRoot, ctx));
}

function renderBackupSection(remind, lastExport) {
  const previewHtml = pendingImport ? `
    <div class="alert-banner" style="flex-direction:column;gap:8px">
      <div class="alert-title">Ready to restore backup (schema v${pendingImport.schema_version})</div>
      <div class="small">
        ${pendingImport.summary.sessions} sessions · ${pendingImport.summary.techniques} wiki pages ·
        ${pendingImport.summary.disciplines} disciplines · ${pendingImport.summary.readiness_logs} readiness logs ·
        ${pendingImport.summary.niggles} niggles
      </div>
      <div class="xs muted">A pre-import safety backup of your current local data will automatically download before replacing.</div>
      <div class="btn-row">
        <button type="button" class="btn btn-secondary btn-sm" data-set-action="cancel-import">Cancel</button>
        <button type="button" class="btn btn-danger btn-sm" data-set-action="confirm-import">Backup &amp; Replace Data</button>
      </div>
    </div>
  ` : '';

  return `
    <div class="card">
      <div class="card-header">
        <span class="card-title">Appearance</span>
        <div class="segmented">
          <button type="button" class="${state.meta.theme !== 'light' ? 'is-active' : ''}" data-set-action="theme" data-val="dark">${icons.moon(13)} Dark</button>
          <button type="button" class="${state.meta.theme === 'light' ? 'is-active' : ''}" data-set-action="theme" data-val="light">${icons.sun(13)} Light</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">JSON Backup &amp; Restore</span>
        ${remind ? `<span class="badge badge-warn">Backup due</span>` : `<span class="badge badge-good">v${dbApi.SCHEMA_VERSION}</span>`}
      </div>
      <div class="small muted">Last export: <strong>${escapeHtml(lastExport)}</strong></div>
      <div class="xs subtle">
        All data lives locally on this device in IndexedDB. Exported JSON uses a versioned <code>schema_version</code> clean for offline Python analysis.
      </div>
      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;min-height:42px" data-set-action="export-json">
          ${icons.download(15)} Export JSON
        </button>
        <label class="btn btn-secondary btn-sm" style="flex:1;min-height:42px;cursor:pointer">
          ${icons.upload(15)} Import JSON
          <input id="import-json-input" type="file" accept="application/json,.json" class="sr-only" />
        </label>
      </div>
      ${previewHtml}
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">AI Coaching Prompt</span>
      </div>
      <div class="xs subtle">Copy your entire Technique Wiki formatted as Markdown to paste into any external LLM.</div>
      <button type="button" class="btn btn-secondary btn-sm" data-set-action="copy-wiki" ${state.techniques.length === 0 ? 'disabled' : ''}>
        ${icons.copy(14)} Copy Full Technique Wiki (${state.techniques.length})
      </button>
    </div>

    <div class="card">
      <div class="xs subtle tabular">
        Stored locally: ${state.sessions.length} sessions · ${state.techniques.length} wiki pages · ${state.readiness_logs.length} readiness logs · ${state.niggles.length} niggles
      </div>
    </div>
  `;
}

function renderDisciplinesList() {
  const items = state.disciplines.map((d, i) => `
    <div class="settings-item" style="${d.archived ? 'opacity:0.55' : ''}">
      <div class="settings-item-head">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <span class="dot" style="--disc-color:${escapeHtml(d.color)};width:11px;height:11px"></span>
          <strong class="small">${escapeHtml(d.name)}</strong>
          ${d.archived ? '<span class="badge">Archived</span>' : `<span class="xs subtle tabular">${d.weekly_target}/wk</span>`}
        </div>
        <div class="btn-row" style="gap:4px">
          <button type="button" class="icon-btn" style="width:32px;height:32px" data-set-action="move-disc" data-id="${escapeHtml(d.id)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icons.arrowUp(14)}</button>
          <button type="button" class="icon-btn" style="width:32px;height:32px" data-set-action="move-disc" data-id="${escapeHtml(d.id)}" data-dir="1" ${i === state.disciplines.length - 1 ? 'disabled' : ''} aria-label="Move down">${icons.arrowDown(14)}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-set-action="edit-disc" data-id="${escapeHtml(d.id)}">Edit</button>
        </div>
      </div>
      <div class="xs subtle">${(d.list_types || []).map((lt) => escapeHtml(lt.label)).join(' · ')}</div>
    </div>
  `).join('');

  return `
    <button type="button" class="btn btn-primary btn-sm" style="min-height:40px" data-set-action="new-disc">
      ${icons.plus(15)} Add Discipline
    </button>
    <div style="display:flex;flex-direction:column;gap:8px">${items}</div>
  `;
}

function renderDisciplineEditor() {
  const d = editingDisc;
  const swatches = PALETTE.map((c) => `
    <button type="button" class="color-swatch ${d.color === c ? 'is-active' : ''}"
      style="background:${c}" data-set-action="disc-color" data-val="${c}" aria-label="Color ${c}"></button>
  `).join('');

  const ltChips = d.list_types.map((lt, idx) => `
    <span class="list-type-chip">
      <span>${escapeHtml(lt.label)}</span>
      <button type="button" data-set-action="rm-lt" data-idx="${idx}" aria-label="Remove ${escapeHtml(lt.label)}">${icons.x(12)}</button>
    </span>
  `).join('');

  return `
    <div class="card">
      <div class="card-header">
        <span class="card-title">${d.id ? 'Edit Discipline' : 'New Discipline'}</span>
        <button type="button" class="btn btn-ghost btn-sm" data-set-action="cancel-disc">Cancel</button>
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="disc-name">Name</label>
          <input id="disc-name" type="text" class="input" value="${escapeHtml(d.name)}" placeholder="e.g. Wrestling" />
        </div>
        <div class="field">
          <label for="disc-short">Short Label</label>
          <input id="disc-short" type="text" class="input" value="${escapeHtml(d.short_name)}" placeholder="e.g. Wrest" maxlength="10" />
        </div>
      </div>

      <div class="field">
        <label>Accent Color</label>
        <div class="btn-row">${swatches}</div>
      </div>

      <div class="field">
        <label for="disc-target">Weekly Session Target</label>
        <input id="disc-target" type="number" min="0" max="20" inputmode="numeric" class="input tabular" value="${escapeHtml(d.weekly_target)}" />
      </div>

      <label class="checkbox-row">
        <input id="disc-carryover" type="checkbox" ${d.carryover_enabled ? 'checked' : ''} />
        <span>Enable 1-week non-compounding carryover</span>
      </label>

      ${d.id ? `
        <label class="checkbox-row">
          <input id="disc-archived" type="checkbox" ${d.archived ? 'checked' : ''} />
          <span>Archive discipline (hides from quick logger)</span>
        </label>
      ` : ''}

      <div class="field">
        <label>Takeaway List Types</label>
        <div class="btn-row" style="gap:6px">${ltChips}</div>
        <div class="inline-add" style="margin-top:4px">
          <input id="new-lt-input" type="text" class="input" placeholder="e.g. Clinch, Footwork..." />
          <button type="button" class="btn btn-secondary" data-set-action="add-lt">Add</button>
        </div>
      </div>

      <button type="button" class="btn btn-primary btn-sm" style="min-height:42px" data-set-action="save-disc">
        ${icons.check(15)} Save Discipline
      </button>
    </div>
  `;
}

function renderCategoriesList() {
  const rows = state.technique_categories.map((c, i) => {
    const count = state.techniques.filter((t) => t.category_id === c.id).length;
    return `
      <div class="settings-item">
        <div class="settings-item-head">
          <input type="text" class="input" style="min-height:38px" data-cat-rename="${escapeHtml(c.id)}" value="${escapeHtml(c.name)}" />
          <div class="btn-row" style="gap:4px;flex-shrink:0">
            <button type="button" class="icon-btn" style="width:32px;height:32px" data-set-action="move-cat" data-id="${escapeHtml(c.id)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icons.arrowUp(14)}</button>
            <button type="button" class="icon-btn" style="width:32px;height:32px" data-set-action="move-cat" data-id="${escapeHtml(c.id)}" data-dir="1" ${i === state.technique_categories.length - 1 ? 'disabled' : ''} aria-label="Move down">${icons.arrowDown(14)}</button>
            ${state.technique_categories.length > 1 ? `<button type="button" class="icon-btn" style="width:32px;height:32px;color:var(--bad)" data-set-action="del-cat" data-id="${escapeHtml(c.id)}" aria-label="Delete">${icons.trash(14)}</button>` : ''}
          </div>
        </div>
        <div class="xs subtle tabular">${count} ${count === 1 ? 'page' : 'pages'}</div>
      </div>
    `;
  }).join('');

  return `
    <div class="inline-add">
      <input id="new-cat-input" type="text" class="input" placeholder="New wiki category..." />
      <button type="button" class="btn btn-primary" style="min-height:44px" data-set-action="add-cat">${icons.plus(15)} Add</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px">${rows}</div>
    <div class="xs subtle">Deleting a category moves its pages to another category automatically.</div>
  `;
}

function bindSettingsEvents(modalRoot, ctx) {
  // Discipline editor inputs
  modalRoot.querySelector('#disc-name')?.addEventListener('input', (e) => { editingDisc.name = e.target.value; });
  modalRoot.querySelector('#disc-short')?.addEventListener('input', (e) => { editingDisc.short_name = e.target.value; });
  modalRoot.querySelector('#disc-target')?.addEventListener('input', (e) => { editingDisc.weekly_target = e.target.value; });
  modalRoot.querySelector('#disc-carryover')?.addEventListener('change', (e) => { editingDisc.carryover_enabled = e.target.checked; });
  modalRoot.querySelector('#disc-archived')?.addEventListener('change', (e) => { editingDisc.archived = e.target.checked; });

  // Category rename on blur/change
  modalRoot.querySelectorAll('[data-cat-rename]').forEach((inp) => {
    inp.addEventListener('change', async (e) => {
      const cat = state.technique_categories.find((c) => c.id === e.target.dataset.catRename);
      if (cat && e.target.value.trim()) {
        await saveCategory({ ...cat, name: e.target.value.trim() });
        ctx.toast('Category renamed');
      }
    });
  });

  // Import file input
  modalRoot.querySelector('#import-json-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = validateImportPayload(parsed);
      if (!res.ok) {
        ctx.toast(res.error, true);
        return;
      }
      pendingImport = res;
      renderSettings(ctx);
    } catch {
      ctx.toast('Could not parse JSON file.', true);
    }
  });

  modalRoot.onclick = async (e) => {
    if (e.target.dataset.modalClose === 'backdrop') {
      ctx.closeModal();
      return;
    }

    const tabBtn = e.target.closest('[data-set-tab]');
    if (tabBtn) {
      settingsTab = tabBtn.dataset.setTab;
      editingDisc = null;
      renderSettings(ctx);
      return;
    }

    const btn = e.target.closest('[data-set-action]');
    if (!btn) return;
    const act = btn.dataset.setAction;

    if (act === 'close') {
      ctx.closeModal();
    } else if (act === 'theme') {
      await setTheme(btn.dataset.val);
      ctx.applyTheme();
      renderSettings(ctx);
    } else if (act === 'export-json') {
      const { filename, exportedAt } = await exportBackup(dbApi);
      state.meta.last_export_at = exportedAt;
      state.meta.sessions_since_export = 0;
      ctx.updateBackupDot();
      ctx.toast(`Exported ${filename}`);
      renderSettings(ctx);
    } else if (act === 'cancel-import') {
      pendingImport = null;
      renderSettings(ctx);
    } else if (act === 'confirm-import') {
      if (!pendingImport) return;
      const { safetyFilename } = await importBackupWithSafety(dbApi, pendingImport.data);
      pendingImport = null;
      await loadAll();
      ctx.applyTheme();
      ctx.updateBackupDot();
      ctx.rerenderActiveTab();
      ctx.toast(safetyFilename ? 'Backup restored (safety copy saved)' : 'Backup restored');
      renderSettings(ctx);
    } else if (act === 'copy-wiki') {
      const md = formatWikiForAI(state.techniques, state.technique_categories, state.disciplines);
      const ok = await copyTextToClipboard(md);
      ctx.toast(ok ? 'Copied full Technique Wiki' : 'Copy failed', !ok);
    } else if (act === 'new-disc') {
      editingDisc = {
        id: null,
        name: '',
        short_name: '',
        color: PALETTE[state.disciplines.length % PALETTE.length],
        weekly_target: 1,
        carryover_enabled: true,
        archived: false,
        list_types: [{ id: 'techniques', label: 'Techniques' }, { id: 'defense', label: 'Defense' }]
      };
      renderSettings(ctx);
    } else if (act === 'edit-disc') {
      const d = state.disciplines.find((x) => x.id === btn.dataset.id);
      if (d) {
        editingDisc = structuredClone(d);
        renderSettings(ctx);
      }
    } else if (act === 'cancel-disc') {
      editingDisc = null;
      renderSettings(ctx);
    } else if (act === 'disc-color') {
      editingDisc.color = btn.dataset.val;
      modalRoot.querySelectorAll('[data-set-action="disc-color"]').forEach((sw) => {
        sw.classList.toggle('is-active', sw.dataset.val === editingDisc.color);
      });
    } else if (act === 'add-lt') {
      const inp = modalRoot.querySelector('#new-lt-input');
      const label = inp?.value.trim();
      if (label) {
        editingDisc.list_types.push({ id: '', label });
        renderSettings(ctx);
      }
    } else if (act === 'rm-lt') {
      editingDisc.list_types.splice(Number(btn.dataset.idx), 1);
      renderSettings(ctx);
    } else if (act === 'save-disc') {
      if (!editingDisc.name.trim()) {
        ctx.toast('Discipline name is required.', true);
        return;
      }
      await saveDiscipline(editingDisc);
      editingDisc = null;
      ctx.rerenderActiveTab();
      ctx.toast('Discipline saved');
      renderSettings(ctx);
    } else if (act === 'move-disc') {
      await reorderDiscipline(btn.dataset.id, Number(btn.dataset.dir));
      ctx.rerenderActiveTab();
      renderSettings(ctx);
    } else if (act === 'add-cat') {
      const inp = modalRoot.querySelector('#new-cat-input');
      const name = inp?.value.trim();
      if (!name) return;
      await saveCategory({ name });
      ctx.rerenderActiveTab();
      ctx.toast('Category added');
      renderSettings(ctx);
    } else if (act === 'move-cat') {
      await reorderCategory(btn.dataset.id, Number(btn.dataset.dir));
      ctx.rerenderActiveTab();
      renderSettings(ctx);
    } else if (act === 'del-cat') {
      const ok = await deleteCategory(btn.dataset.id);
      if (ok) {
        ctx.rerenderActiveTab();
        ctx.toast('Category deleted');
        renderSettings(ctx);
      }
    }
  };
}
