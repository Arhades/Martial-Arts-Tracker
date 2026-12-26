import {
  deleteTechnique,
  getActiveDisciplines,
  getCategoryById,
  getDisciplineById,
  getTechniqueById,
  saveTechnique,
  state
} from '../state.js';
import { copyTextToClipboard, formatTechniqueForAI, formatWikiForAI } from '../utils/ai-export.js';
import { computeConfidenceSeries, getLatestConfidenceMap } from '../utils/analytics.js';
import { icons } from '../utils/icons.js';
import { computeBacklinks, escapeHtml, renderMarkdown, safeHttpUrl } from '../utils/markdown.js';

const STATUSES = [
  { id: 'new', label: 'New', cls: '' },
  { id: 'drilling', label: 'Drilling', cls: 'badge-warn' },
  { id: 'sparring', label: 'Sparring', cls: 'badge-accent' },
  { id: 'a_game', label: 'A-Game', cls: 'badge-good' }
];

const STATUS_MAP = new Map(STATUSES.map((s) => [s.id, s]));

let pageStack = []; // history stack of technique ids when following [[links]]
let activeModalMode = null; // null | 'view' | 'edit'
let editDraft = null;
let confirmDeleteTechId = null;

export function renderTechniquesView(container, ctx) {
  const confMap = getLatestConfidenceMap(state.sessions);
  const query = state.ui.wikiSearch.trim().toLowerCase();

  const filtered = state.techniques.filter((t) => {
    if (state.ui.wikiDiscipline !== 'all' && t.discipline_id !== state.ui.wikiDiscipline) return false;
    if (state.ui.wikiCategory !== 'all' && t.category_id !== state.ui.wikiCategory) return false;
    if (state.ui.wikiStatus !== 'all' && t.status !== state.ui.wikiStatus) return false;
    if (query) {
      const hay = `${t.title} ${t.position} ${t.body_md}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const groupedHtml = state.technique_categories.map((cat) => {
    const items = filtered.filter((t) => t.category_id === cat.id);
    if (items.length === 0) return '';
    return `
      <div class="wiki-group">
        <div class="wiki-group-label">${escapeHtml(cat.name)} (${items.length})</div>
        ${items.map((t) => {
          const disc = t.discipline_id === 'all' ? null : getDisciplineById(t.discipline_id);
          const st = STATUS_MAP.get(t.status) || STATUSES[0];
          const conf = confMap.get(t.id) || confMap.get(`title:${t.title.trim().toLowerCase()}`);
          return `
            <button type="button" class="wiki-item" data-action="open-tech" data-id="${escapeHtml(t.id)}">
              <div class="wiki-item-main">
                <div class="wiki-item-title">${escapeHtml(t.title)}</div>
                <div class="wiki-item-sub">
                  <span class="dot" style="--disc-color:${escapeHtml(disc?.color || 'var(--neutral)')}"></span>
                  <span>${escapeHtml(disc?.short_name || 'All')}</span>
                  ${t.position ? `<span>· ${escapeHtml(t.position)}</span>` : ''}
                </div>
              </div>
              <div class="wiki-item-right">
                <span class="badge ${st.cls}">${st.label}</span>
                ${conf ? `<span class="xs muted tabular">${conf.rating}/10</span>` : ''}
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }).join('');

  const discOptions = [
    `<option value="all" ${state.ui.wikiDiscipline === 'all' ? 'selected' : ''}>All Disciplines</option>`,
    ...state.disciplines.map((d) =>
      `<option value="${escapeHtml(d.id)}" ${state.ui.wikiDiscipline === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
    )
  ].join('');

  const catOptions = [
    `<option value="all" ${state.ui.wikiCategory === 'all' ? 'selected' : ''}>All Categories</option>`,
    ...state.technique_categories.map((c) =>
      `<option value="${escapeHtml(c.id)}" ${state.ui.wikiCategory === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
    )
  ].join('');

  const statusPills = [
    { id: 'all', label: 'All' },
    ...STATUSES
  ].map((s) => `
    <button type="button" class="pill pill-sm ${state.ui.wikiStatus === s.id ? 'is-active' : ''}"
      data-action="filter-status" data-val="${s.id}">${s.label}</button>
  `).join('');

  container.innerHTML = `
    <section class="card" style="gap:10px">
      <div class="card-header">
        <span class="card-title">${state.techniques.length} ${state.techniques.length === 1 ? 'Page' : 'Pages'}</span>
        <div class="btn-row">
          <button type="button" class="btn btn-secondary btn-sm" data-action="copy-wiki" ${state.techniques.length === 0 ? 'disabled' : ''}>
            ${icons.copy(14)} Copy AI
          </button>
          <button type="button" class="btn btn-primary btn-sm" style="min-height:36px" data-action="new-tech">
            ${icons.plus(15)} New
          </button>
        </div>
      </div>

      <div class="field" style="position:relative">
        <input id="wiki-search" type="search" class="input" placeholder="Search techniques, positions, cues..."
          value="${escapeHtml(state.ui.wikiSearch)}" />
      </div>

      <div class="grid-2">
        <select id="wiki-filter-disc" class="select" aria-label="Filter by discipline">${discOptions}</select>
        <select id="wiki-filter-cat" class="select" aria-label="Filter by category">${catOptions}</select>
      </div>

      <div class="pill-row">${statusPills}</div>
    </section>

    <section id="wiki-results" style="display:flex;flex-direction:column;gap:12px">
      ${groupedHtml || `
        <div class="empty-state">
          ${state.techniques.length === 0
            ? 'Your Technique Wiki is empty. Tap <strong>New</strong> to document a move, cue, or sequence with [[Wiki Links]].'
            : 'No techniques match your current filters.'}
        </div>
      `}
    </section>
  `;

  container.querySelector('#wiki-search')?.addEventListener('input', (e) => {
    state.ui.wikiSearch = e.target.value;
    // Update only results to keep keyboard focus
    const res = container.querySelector('#wiki-results');
    if (res) {
      const q = state.ui.wikiSearch.trim().toLowerCase();
      const nextFiltered = state.techniques.filter((t) => {
        if (state.ui.wikiDiscipline !== 'all' && t.discipline_id !== state.ui.wikiDiscipline) return false;
        if (state.ui.wikiCategory !== 'all' && t.category_id !== state.ui.wikiCategory) return false;
        if (state.ui.wikiStatus !== 'all' && t.status !== state.ui.wikiStatus) return false;
        if (q && !`${t.title} ${t.position} ${t.body_md}`.toLowerCase().includes(q)) return false;
        return true;
      });
      res.innerHTML = buildGroupedHtml(nextFiltered, confMap) || '<div class="empty-state">No techniques match your search.</div>';
    }
  });

  container.querySelector('#wiki-filter-disc')?.addEventListener('change', (e) => {
    state.ui.wikiDiscipline = e.target.value;
    renderTechniquesView(container, ctx);
  });

  container.querySelector('#wiki-filter-cat')?.addEventListener('change', (e) => {
    state.ui.wikiCategory = e.target.value;
    renderTechniquesView(container, ctx);
  });

  container.onclick = async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'filter-status') {
      state.ui.wikiStatus = btn.dataset.val;
      renderTechniquesView(container, ctx);
    } else if (action === 'new-tech') {
      openEditor(null, '', container, ctx);
    } else if (action === 'open-tech') {
      pageStack = [];
      openViewer(btn.dataset.id, container, ctx);
    } else if (action === 'copy-wiki') {
      const md = formatWikiForAI(state.techniques, state.technique_categories, state.disciplines);
      const ok = await copyTextToClipboard(md);
      ctx.toast(ok ? 'Copied entire Technique Wiki for AI' : 'Copy failed', !ok);
    }
  };
}

function buildGroupedHtml(filtered, confMap) {
  return state.technique_categories.map((cat) => {
    const items = filtered.filter((t) => t.category_id === cat.id);
    if (items.length === 0) return '';
    return `
      <div class="wiki-group">
        <div class="wiki-group-label">${escapeHtml(cat.name)} (${items.length})</div>
        ${items.map((t) => {
          const disc = t.discipline_id === 'all' ? null : getDisciplineById(t.discipline_id);
          const st = STATUS_MAP.get(t.status) || STATUSES[0];
          const conf = confMap.get(t.id) || confMap.get(`title:${t.title.trim().toLowerCase()}`);
          return `
            <button type="button" class="wiki-item" data-action="open-tech" data-id="${escapeHtml(t.id)}">
              <div class="wiki-item-main">
                <div class="wiki-item-title">${escapeHtml(t.title)}</div>
                <div class="wiki-item-sub">
                  <span class="dot" style="--disc-color:${escapeHtml(disc?.color || 'var(--neutral)')}"></span>
                  <span>${escapeHtml(disc?.short_name || 'All')}</span>
                  ${t.position ? `<span>· ${escapeHtml(t.position)}</span>` : ''}
                </div>
              </div>
              <div class="wiki-item-right">
                <span class="badge ${st.cls}">${st.label}</span>
                ${conf ? `<span class="xs muted tabular">${conf.rating}/10</span>` : ''}
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }).join('');
}

function openViewer(techId, listContainer, ctx) {
  const tech = getTechniqueById(techId);
  if (!tech) return;
  activeModalMode = 'view';
  confirmDeleteTechId = null;

  const cat = getCategoryById(tech.category_id);
  const disc = tech.discipline_id === 'all' ? null : getDisciplineById(tech.discipline_id);
  const safeUrl = safeHttpUrl(tech.ref_url);
  const backlinks = computeBacklinks(tech, state.techniques);
  const confPoints = computeConfidenceSeries(state.sessions, `id:${tech.id}`);
  const latestConf = confPoints[confPoints.length - 1];

  const statusBtns = STATUSES.map((s) => `
    <button type="button" class="pill pill-sm ${tech.status === s.id ? 'is-active' : ''}"
      data-modal-action="quick-status" data-val="${s.id}">${s.label}</button>
  `).join('');

  const bodyRendered = tech.body_md && tech.body_md.trim()
    ? renderMarkdown(tech.body_md, state.techniques)
    : '<p class="subtle small">No notes yet. Tap Edit to add cues, steps, or [[Wiki Links]].</p>';

  const backlinksHtml = backlinks.length > 0 ? `
    <hr class="divider" />
    <div>
      <div class="takeaway-group-title">Linked from (${backlinks.length})</div>
      <div class="btn-row">
        ${backlinks.map((b) => `
          <button type="button" class="wiki-link resolved" data-wiki-id="${escapeHtml(b.id)}">${escapeHtml(b.title)}</button>
        `).join('')}
      </div>
    </div>
  ` : '';

  const html = `
    <div class="modal-backdrop" data-modal-close="backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(tech.title)}">
        <div class="sheet-header">
          <div class="sheet-title-wrap">
            ${pageStack.length > 0
              ? `<button type="button" class="icon-btn" style="width:38px;height:38px" data-modal-action="back" aria-label="Back">${icons.arrowLeft(18)}</button>`
              : ''}
            <h2 class="sheet-title">${escapeHtml(tech.title)}</h2>
          </div>
          <button type="button" class="icon-btn" style="width:38px;height:38px" data-modal-action="close" aria-label="Close">${icons.x(18)}</button>
        </div>

        <div class="sheet-body">
          <div class="btn-row">
            <span class="badge"><span class="dot" style="--disc-color:${escapeHtml(disc?.color || 'var(--neutral)')}"></span> ${escapeHtml(disc?.name || 'All Disciplines')}</span>
            ${cat ? `<span class="badge">${escapeHtml(cat.name)}</span>` : ''}
            ${tech.position ? `<span class="badge">${escapeHtml(tech.position)}</span>` : ''}
            ${latestConf ? `<span class="badge badge-accent tabular">Conf ${latestConf.rating}/10 (${confPoints.length} logs)</span>` : ''}
          </div>

          <div class="pill-row" role="group" aria-label="Technique status">
            ${statusBtns}
          </div>

          ${safeUrl ? `
            <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="align-self:flex-start;text-decoration:none">
              ${icons.external(14)} Open Reference Link
            </a>
          ` : ''}

          <div class="card" style="background:var(--surface)">
            <div class="md-prose">${bodyRendered}</div>
          </div>

          ${backlinksHtml}
        </div>

        <div class="sheet-footer" style="justify-content:space-between">
          <div class="btn-row">
            <button type="button" class="btn btn-secondary btn-sm" data-modal-action="copy-ai">
              ${icons.copy(14)} Copy for AI
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-modal-action="edit">
              ${icons.edit(14)} Edit
            </button>
          </div>
          ${confirmDeleteTechId === tech.id
            ? `<button type="button" class="btn btn-danger btn-sm" data-modal-action="confirm-delete">Confirm Delete</button>`
            : `<button type="button" class="btn btn-ghost btn-sm" data-modal-action="ask-delete" aria-label="Delete technique">${icons.trash(15)}</button>`
          }
        </div>
      </div>
    </div>
  `;

  ctx.setModal(html, (modalRoot) => {
    modalRoot.onclick = async (e) => {
      if (e.target.dataset.modalClose === 'backdrop') {
        ctx.closeModal();
        return;
      }

      const wikiBtn = e.target.closest('[data-wiki-id]');
      if (wikiBtn) {
        pageStack.push(tech.id);
        openViewer(wikiBtn.dataset.wikiId, listContainer, ctx);
        return;
      }

      const createBtn = e.target.closest('[data-wiki-create]');
      if (createBtn) {
        pageStack.push(tech.id);
        openEditor(null, createBtn.dataset.wikiCreate, listContainer, ctx);
        return;
      }

      const actionBtn = e.target.closest('[data-modal-action]');
      if (!actionBtn) return;
      const act = actionBtn.dataset.modalAction;

      if (act === 'close') {
        ctx.closeModal();
      } else if (act === 'back') {
        const prevId = pageStack.pop();
        if (prevId) openViewer(prevId, listContainer, ctx);
      } else if (act === 'quick-status') {
        await saveTechnique({ ...tech, status: actionBtn.dataset.val });
        renderTechniquesView(listContainer, ctx);
        openViewer(tech.id, listContainer, ctx);
      } else if (act === 'copy-ai') {
        const md = formatTechniqueForAI(tech, cat, disc);
        const ok = await copyTextToClipboard(md);
        ctx.toast(ok ? 'Copied technique prompt' : 'Copy failed', !ok);
      } else if (act === 'edit') {
        openEditor(tech, '', listContainer, ctx);
      } else if (act === 'ask-delete') {
        confirmDeleteTechId = tech.id;
        openViewer(tech.id, listContainer, ctx);
      } else if (act === 'confirm-delete') {
        await deleteTechnique(tech.id);
        ctx.closeModal();
        ctx.toast('Technique deleted');
        renderTechniquesView(listContainer, ctx);
      }
    };
  });
}

function openEditor(existingTech, prefillTitle, listContainer, ctx) {
  activeModalMode = 'edit';
  const defaultDisc = state.ui.wikiDiscipline !== 'all' ? state.ui.wikiDiscipline : state.ui.selectedDisciplineId;
  const defaultCat = state.ui.wikiCategory !== 'all' ? state.ui.wikiCategory : (state.technique_categories[0]?.id || '');

  editDraft = existingTech ? {
    id: existingTech.id,
    title: existingTech.title,
    category_id: existingTech.category_id,
    discipline_id: existingTech.discipline_id,
    position: existingTech.position || '',
    status: existingTech.status || 'new',
    ref_url: existingTech.ref_url || '',
    body_md: existingTech.body_md || ''
  } : {
    id: null,
    title: prefillTitle || '',
    category_id: defaultCat,
    discipline_id: defaultDisc || 'all',
    position: '',
    status: 'new',
    ref_url: '',
    body_md: ''
  };

  const discOptions = [
    `<option value="all" ${editDraft.discipline_id === 'all' ? 'selected' : ''}>All / Universal</option>`,
    ...getActiveDisciplines().map((d) =>
      `<option value="${escapeHtml(d.id)}" ${editDraft.discipline_id === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
    )
  ].join('');

  const catOptions = state.technique_categories.map((c) =>
    `<option value="${escapeHtml(c.id)}" ${editDraft.category_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
  ).join('');

  const statusPills = STATUSES.map((s) => `
    <button type="button" class="pill pill-sm ${editDraft.status === s.id ? 'is-active' : ''}"
      data-modal-action="set-status" data-val="${s.id}">${s.label}</button>
  `).join('');

  const linkPickerOptions = state.techniques
    .filter((t) => t.id !== editDraft.id)
    .map((t) => `<option value="${escapeHtml(t.title)}">${escapeHtml(t.title)}</option>`)
    .join('');

  const html = `
    <div class="modal-backdrop" data-modal-close="backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${editDraft.id ? 'Edit Technique' : 'New Technique'}">
        <div class="sheet-header">
          <h2 class="sheet-title">${editDraft.id ? 'Edit Technique' : 'New Technique'}</h2>
          <button type="button" class="icon-btn" style="width:38px;height:38px" data-modal-action="close" aria-label="Close">${icons.x(18)}</button>
        </div>

        <div class="sheet-body">
          <div class="field">
            <label for="tech-title">Title</label>
            <input id="tech-title" type="text" class="input" placeholder="e.g. Elbow-Knee Escape" value="${escapeHtml(editDraft.title)}" />
          </div>

          <div class="grid-2">
            <div class="field">
              <label for="tech-disc">Discipline</label>
              <select id="tech-disc" class="select">${discOptions}</select>
            </div>
            <div class="field">
              <label for="tech-cat">Category</label>
              <select id="tech-cat" class="select">${catOptions}</select>
            </div>
          </div>

          <div class="field">
            <label for="tech-pos">Position / Area</label>
            <input id="tech-pos" type="text" class="input" placeholder="e.g. Mount, Clinch, Closed Guard" value="${escapeHtml(editDraft.position)}" />
          </div>

          <div class="field">
            <label>Status</label>
            <div class="pill-row pill-wrap">${statusPills}</div>
          </div>

          <div class="field">
            <label for="tech-url">Reference URL (optional)</label>
            <input id="tech-url" type="url" class="input" placeholder="https://youtube.com/..." value="${escapeHtml(editDraft.ref_url)}" />
          </div>

          <div class="field">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <label for="tech-body">Markdown Notes</label>
              ${linkPickerOptions ? `
                <select id="insert-link-select" class="select" style="width:auto;min-height:34px;padding:4px 8px;font-size:13px">
                  <option value="">+ Insert [[Link]]</option>
                  ${linkPickerOptions}
                </select>
              ` : ''}
            </div>
            <textarea id="tech-body" class="textarea" style="min-height:170px;font-family:var(--font-mono);font-size:16px"
              placeholder="# Cues&#10;- Frame on hip, not chest&#10;- **Bridge** then shrimp&#10;&#10;Follow up: [[Half-Guard Underhook]]">${escapeHtml(editDraft.body_md)}</textarea>
            <span class="xs subtle">Supports # / ## / ###, **bold**, lists, and [[Wiki Links]].</span>
          </div>
        </div>

        <div class="sheet-footer">
          <button type="button" class="btn btn-secondary" style="flex:1" data-modal-action="cancel">Cancel</button>
          <button type="button" class="btn btn-primary" style="flex:2;min-height:44px" data-modal-action="save">
            ${icons.check(16)} Save Page
          </button>
        </div>
      </div>
    </div>
  `;

  ctx.setModal(html, (modalRoot) => {
    modalRoot.querySelector('#tech-title')?.addEventListener('input', (e) => { editDraft.title = e.target.value; });
    modalRoot.querySelector('#tech-disc')?.addEventListener('change', (e) => { editDraft.discipline_id = e.target.value; });
    modalRoot.querySelector('#tech-cat')?.addEventListener('change', (e) => { editDraft.category_id = e.target.value; });
    modalRoot.querySelector('#tech-pos')?.addEventListener('input', (e) => { editDraft.position = e.target.value; });
    modalRoot.querySelector('#tech-url')?.addEventListener('input', (e) => { editDraft.ref_url = e.target.value; });
    modalRoot.querySelector('#tech-body')?.addEventListener('input', (e) => { editDraft.body_md = e.target.value; });

    modalRoot.querySelector('#insert-link-select')?.addEventListener('change', (e) => {
      const target = e.target.value;
      if (!target) return;
      const ta = modalRoot.querySelector('#tech-body');
      const snippet = `[[${target}]]`;
      if (ta) {
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, start) + snippet + ta.value.slice(end);
        editDraft.body_md = ta.value;
        ta.focus();
      }
      e.target.value = '';
    });

    modalRoot.onclick = async (e) => {
      if (e.target.dataset.modalClose === 'backdrop') {
        ctx.closeModal();
        return;
      }
      const btn = e.target.closest('[data-modal-action]');
      if (!btn) return;
      const act = btn.dataset.modalAction;

      if (act === 'close') {
        ctx.closeModal();
      } else if (act === 'cancel') {
        if (editDraft.id) openViewer(editDraft.id, listContainer, ctx);
        else if (pageStack.length > 0) openViewer(pageStack.pop(), listContainer, ctx);
        else ctx.closeModal();
      } else if (act === 'set-status') {
        editDraft.status = btn.dataset.val;
        modalRoot.querySelectorAll('[data-modal-action="set-status"]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.val === editDraft.status);
        });
      } else if (act === 'save') {
        const title = editDraft.title.trim();
        if (!title) {
          ctx.toast('Technique title is required.', true);
          modalRoot.querySelector('#tech-title')?.focus();
          return;
        }
        const saved = await saveTechnique(editDraft);
        ctx.toast(editDraft.id ? 'Technique updated' : 'Technique saved');
        renderTechniquesView(listContainer, ctx);
        openViewer(saved.id, listContainer, ctx);
      }
    };
  });
}
