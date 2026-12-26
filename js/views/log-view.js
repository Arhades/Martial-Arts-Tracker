import {
  deleteSession,
  getActiveDisciplines,
  getDisciplineById,
  saveSession,
  setDefaultDiscipline,
  state
} from '../state.js';
import { uid } from '../db.js';
import { copyTextToClipboard, formatSessionForAI } from '../utils/ai-export.js';
import { formatDateWithDay, todayISO } from '../utils/dates.js';
import { icons } from '../utils/icons.js';
import { escapeHtml } from '../utils/markdown.js';

const RPE_HINTS = {
  1: 'Very light',
  2: 'Easy flow',
  3: 'Light drilling',
  4: 'Moderate tech',
  5: 'Steady class',
  6: 'Solid work',
  7: 'Hard sparring',
  8: 'Very hard',
  9: 'Near max',
  10: 'All-out / comp'
};

const OUTCOME_CYCLE = { good: 'bad', bad: 'neutral', neutral: 'good' };

function freshDraft(disciplineId) {
  const disc = getDisciplineById(disciplineId) || getActiveDisciplines()[0];
  return {
    id: null,
    date: todayISO(),
    discipline_id: disc?.id || 'bjj-gi',
    duration_min: 90,
    rounds: '',
    rpe: 7,
    main_focus: '',
    takeaways: [],
    activeListTypeId: disc?.list_types?.[0]?.id || '',
    confidence_entries: [],
    confDraftTitle: '',
    confDraftRating: 6,
    notes: '',
    openTakeaways: false,
    openConfidence: false,
    openNotes: false
  };
}

let draft = null;
let expandedSessionId = null;
let confirmDeleteId = null;

function ensureDraft() {
  if (!draft) {
    draft = freshDraft(state.ui.selectedDisciplineId);
  }
  const disc = getDisciplineById(draft.discipline_id);
  if (disc && !disc.list_types.some((lt) => lt.id === draft.activeListTypeId)) {
    draft.activeListTypeId = disc.list_types[0]?.id || '';
  }
}

function outcomeIcon(outcome) {
  if (outcome === 'good') return icons.check(16);
  if (outcome === 'bad') return icons.x(16);
  return icons.dot(14);
}

function outcomeLabel(outcome) {
  if (outcome === 'good') return 'Went right (tap to cycle)';
  if (outcome === 'bad') return 'Caught me / fix (tap to cycle)';
  return 'Neutral (tap to cycle)';
}

export function renderLogView(container, ctx) {
  ensureDraft();
  const activeDiscs = getActiveDisciplines();
  const disc = getDisciplineById(draft.discipline_id) || activeDiscs[0];
  const srpe = Math.max(0, Math.round(Number(draft.duration_min) || 0)) * (Number(draft.rpe) || 0);
  const isEditing = Boolean(draft.id);

  const wikiOptions = state.techniques
    .map((t) => `<option value="${escapeHtml(t.title)}"></option>`)
    .join('');

  const discPills = activeDiscs.map((d) => `
    <button type="button" class="pill ${d.id === draft.discipline_id ? 'is-active' : ''}"
      style="--disc-color:${escapeHtml(d.color)}"
      data-action="select-disc" data-id="${escapeHtml(d.id)}">
      <span class="dot" style="--disc-color:${escapeHtml(d.color)}"></span>
      <span>${escapeHtml(d.short_name || d.name)}</span>
    </button>
  `).join('');

  const rpeButtons = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `
    <button type="button" class="scale-btn ${Number(draft.rpe) === n ? 'is-active' : ''}"
      data-action="set-rpe" data-val="${n}" aria-label="RPE ${n}">${n}</button>
  `).join('');

  const durationChips = [45, 60, 90, 120].map((m) => `
    <button type="button" class="chip ${Number(draft.duration_min) === m ? 'is-active' : ''}"
      data-action="set-duration" data-val="${m}">${m}m</button>
  `).join('');

  // Takeaways grouped tabs
  const listTypes = disc?.list_types || [{ id: 'notes', label: 'Key Points' }];
  const activeLtId = listTypes.some((lt) => lt.id === draft.activeListTypeId)
    ? draft.activeListTypeId
    : listTypes[0].id;
  draft.activeListTypeId = activeLtId;

  const ltTabs = listTypes.map((lt) => {
    const count = draft.takeaways.filter((t) => t.list_type_id === lt.id).length;
    return `
      <button type="button" class="pill pill-sm ${lt.id === activeLtId ? 'is-active' : ''}"
        style="--disc-color:${escapeHtml(disc?.color || 'var(--accent)')}"
        data-action="select-lt" data-id="${escapeHtml(lt.id)}">
        <span>${escapeHtml(lt.label)}</span>
        ${count ? `<span class="badge">${count}</span>` : ''}
      </button>
    `;
  }).join('');

  const visibleTakeaways = draft.takeaways.filter((t) => t.list_type_id === activeLtId);
  const takeawayRows = visibleTakeaways.length > 0
    ? visibleTakeaways.map((t) => `
      <div class="takeaway-row">
        <button type="button" class="outcome-btn is-${t.outcome}"
          data-action="cycle-outcome" data-id="${escapeHtml(t.id)}"
          aria-label="${outcomeLabel(t.outcome)}">
          ${outcomeIcon(t.outcome)}
        </button>
        <span class="takeaway-text">${escapeHtml(t.text)}</span>
        <button type="button" class="icon-btn" style="width:34px;height:34px"
          data-action="remove-takeaway" data-id="${escapeHtml(t.id)}" aria-label="Remove item">
          ${icons.x(15)}
        </button>
      </div>
    `).join('')
    : `<div class="xs subtle">No items in ${escapeHtml(listTypes.find((l) => l.id === activeLtId)?.label || 'this list')} yet.</div>`;

  // Confidence entries
  const confButtons = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `
    <button type="button" class="scale-btn ${Number(draft.confDraftRating) === n ? 'is-active' : ''}"
      style="min-height:36px;font-size:13px"
      data-action="set-conf-rating" data-val="${n}">${n}</button>
  `).join('');

  const confRows = draft.confidence_entries.length > 0
    ? draft.confidence_entries.map((c, idx) => `
      <div class="takeaway-row">
        <span class="badge badge-accent tabular" style="min-width:44px;justify-content:center">${c.rating}/10</span>
        <span class="takeaway-text">${escapeHtml(c.technique_title)}</span>
        <button type="button" class="icon-btn" style="width:34px;height:34px"
          data-action="remove-conf" data-idx="${idx}" aria-label="Remove confidence rating">
          ${icons.x(15)}
        </button>
      </div>
    `).join('')
    : `<div class="xs subtle">Rate techniques worked to track progress over time.</div>`;

  // Recent sessions filtered
  const recent = state.sessions
    .filter((s) => state.ui.historyFilter === 'all' || s.discipline_id === state.ui.selectedDisciplineId)
    .slice(0, 15);

  const historyHtml = recent.length > 0
    ? recent.map((s) => renderSessionCard(s)).join('')
    : `<div class="empty-state">No sessions logged${state.ui.historyFilter === 'discipline' ? ' for this discipline' : ''} yet. Your first one takes under 30 seconds.</div>`;

  container.innerHTML = `
    <datalist id="wiki-titles-list">${wikiOptions}</datalist>

    <section class="card" aria-label="Log training session">
      ${isEditing ? `
        <div class="card-header">
          <span class="badge badge-accent">Editing Session</span>
          <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-edit">Cancel</button>
        </div>
      ` : ''}

      <div class="pill-row" role="radiogroup" aria-label="Discipline">
        ${discPills}
      </div>

      <div class="grid-auto-date">
        <div class="field">
          <label for="log-date">Date</label>
          <input id="log-date" type="date" class="input tabular" value="${escapeHtml(draft.date)}" />
        </div>
        <div class="srpe-badge" title="Session load = Duration × RPE">
          <span class="srpe-label">sRPE Load</span>
          <span class="srpe-value" id="srpe-live">${srpe}</span>
        </div>
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="log-duration">Duration (min)</label>
          <input id="log-duration" type="number" inputmode="numeric" min="1" max="600" class="input tabular" value="${escapeHtml(draft.duration_min)}" />
        </div>
        <div class="field">
          <label for="log-rounds">Rounds (optional)</label>
          <input id="log-rounds" type="number" inputmode="numeric" min="0" max="100" placeholder="e.g. 6" class="input tabular" value="${escapeHtml(draft.rounds)}" />
        </div>
      </div>
      <div class="btn-row" style="margin-top:-6px">
        ${durationChips}
      </div>

      <div class="field">
        <div style="display:flex;justify-content:space-between;align-items:baseline">
          <label>Session RPE (1–10)</label>
          <span class="xs muted tabular" id="rpe-hint">${draft.rpe}/10 · ${RPE_HINTS[draft.rpe] || ''}</span>
        </div>
        <div class="scale-bar" role="group" aria-label="RPE rating">
          ${rpeButtons}
        </div>
      </div>

      <div class="field">
        <label for="log-focus">Main focus / technique to work on</label>
        <input id="log-focus" type="text" list="wiki-titles-list" class="input"
          placeholder="e.g. Half-guard underhook, jab-low kick"
          value="${escapeHtml(draft.main_focus)}" />
      </div>

      <details class="accordion" id="acc-takeaways" ${draft.openTakeaways ? 'open' : ''}>
        <summary>
          <span class="summary-left">
            <span class="summary-chevron">${icons.chevronRight(15)}</span>
            <span>Sparring / Drilling Takeaways</span>
          </span>
          <span class="badge tabular">${draft.takeaways.length}</span>
        </summary>
        <div class="accordion-body">
          <div class="pill-row">${ltTabs}</div>
          <div class="inline-add">
            <input id="takeaway-input" type="text" class="input" list="wiki-titles-list"
              placeholder="Add ${escapeHtml(listTypes.find((l) => l.id === activeLtId)?.label || 'item')}..." />
            <button type="button" class="btn btn-secondary" data-action="add-takeaway">${icons.plus(16)} Add</button>
          </div>
          <div class="xs subtle">Tap icon to cycle: ✓ went right · ✗ caught me · • neutral</div>
          <div class="takeaway-list">${takeawayRows}</div>
        </div>
      </details>

      <details class="accordion" id="acc-confidence" ${draft.openConfidence ? 'open' : ''}>
        <summary>
          <span class="summary-left">
            <span class="summary-chevron">${icons.chevronRight(15)}</span>
            <span>Technique Confidence</span>
          </span>
          <span class="badge tabular">${draft.confidence_entries.length}</span>
        </summary>
        <div class="accordion-body">
          <input id="conf-title-input" type="text" class="input" list="wiki-titles-list"
            placeholder="Technique name (autocompletes wiki)"
            value="${escapeHtml(draft.confDraftTitle)}" />
          <div class="scale-bar">${confButtons}</div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="add-conf">
            ${icons.plus(15)} Add Confidence (${draft.confDraftRating}/10)
          </button>
          <div class="takeaway-list">${confRows}</div>
        </div>
      </details>

      <details class="accordion" id="acc-notes" ${draft.openNotes ? 'open' : ''}>
        <summary>
          <span class="summary-left">
            <span class="summary-chevron">${icons.chevronRight(15)}</span>
            <span>Notes</span>
          </span>
          <span class="xs subtle">${draft.notes.trim() ? 'Added' : 'Optional'}</span>
        </summary>
        <div class="accordion-body">
          <textarea id="log-notes" class="textarea" placeholder="Key cues, partner reactions, reminders for next class...">${escapeHtml(draft.notes)}</textarea>
        </div>
      </details>

      <button type="button" class="btn btn-primary btn-block" data-action="save-session">
        ${icons.check(18)}
        <span>${isEditing ? 'Update Session' : 'Save Session'}</span>
      </button>
    </section>

    <section aria-label="Recent sessions" style="display:flex;flex-direction:column;gap:10px">
      <div class="section-heading">
        <h2>Recent · ${state.ui.historyFilter === 'all' ? 'All' : escapeHtml(getDisciplineById(state.ui.selectedDisciplineId)?.short_name || '')}</h2>
        <div class="segmented" role="group" aria-label="Filter recent sessions">
          <button type="button" class="${state.ui.historyFilter === 'discipline' ? 'is-active' : ''}" data-action="filter-hist" data-val="discipline">This</button>
          <button type="button" class="${state.ui.historyFilter === 'all' ? 'is-active' : ''}" data-action="filter-hist" data-val="all">All</button>
        </div>
      </div>
      ${historyHtml}
    </section>
  `;

  bindLogEvents(container, ctx);
}

function renderSessionCard(s) {
  const disc = getDisciplineById(s.discipline_id);
  const ltMap = new Map((disc?.list_types || []).map((lt) => [lt.id, lt.label]));
  const isExpanded = expandedSessionId === s.id;
  const goodCount = (s.takeaways || []).filter((t) => t.outcome === 'good').length;
  const badCount = (s.takeaways || []).filter((t) => t.outcome === 'bad').length;
  const load = s.srpe_load ?? s.duration_min * s.rpe;

  let bodyHtml = '';
  if (isExpanded) {
    const grouped = new Map();
    for (const t of s.takeaways || []) {
      const label = ltMap.get(t.list_type_id) || 'General';
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label).push(t);
    }

    const takeawaysHtml = [...grouped.entries()].map(([label, items]) => `
      <div>
        <div class="takeaway-group-title">${escapeHtml(label)}</div>
        <div class="takeaway-list">
          ${items.map((t) => `
            <div class="takeaway-row" style="padding:5px 8px">
              <span class="outcome-btn is-${t.outcome}" style="width:26px;height:26px;pointer-events:none">${outcomeIcon(t.outcome)}</span>
              <span class="takeaway-text small">${escapeHtml(t.text)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    const confHtml = (s.confidence_entries || []).length > 0 ? `
      <div>
        <div class="takeaway-group-title">Technique Confidence</div>
        <div class="btn-row">
          ${s.confidence_entries.map((c) => `
            <span class="badge badge-accent tabular">${escapeHtml(c.technique_title)} · ${c.rating}/10</span>
          `).join('')}
        </div>
      </div>
    ` : '';

    const notesHtml = s.notes ? `
      <div>
        <div class="takeaway-group-title">Notes</div>
        <div class="small muted" style="white-space:pre-wrap">${escapeHtml(s.notes)}</div>
      </div>
    ` : '';

    bodyHtml = `
      <div class="session-card-body">
        ${s.main_focus ? `<div class="small"><strong>Focus:</strong> ${escapeHtml(s.main_focus)}</div>` : ''}
        ${takeawaysHtml}
        ${confHtml}
        ${notesHtml}
        <div class="btn-row" style="justify-content:space-between;padding-top:4px">
          <div class="btn-row">
            <button type="button" class="btn btn-secondary btn-sm" data-action="copy-ai-session" data-id="${escapeHtml(s.id)}">
              ${icons.copy(14)} Copy for AI
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="edit-session" data-id="${escapeHtml(s.id)}">
              ${icons.edit(14)} Edit
            </button>
          </div>
          ${confirmDeleteId === s.id
            ? `<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete-session" data-id="${escapeHtml(s.id)}">Confirm Delete</button>`
            : `<button type="button" class="btn btn-ghost btn-sm" data-action="ask-delete-session" data-id="${escapeHtml(s.id)}" aria-label="Delete session">${icons.trash(14)}</button>`
          }
        </div>
      </div>
    `;
  }

  return `
    <article class="session-card">
      <button type="button" class="session-card-head" data-action="toggle-session" data-id="${escapeHtml(s.id)}" aria-expanded="${isExpanded}">
        <div class="session-top-row">
          <span class="session-meta-left">
            <span class="dot" style="--disc-color:${escapeHtml(disc?.color || 'var(--accent)')}"></span>
            <span class="session-disc-name">${escapeHtml(disc?.name || s.discipline_id)}</span>
            <span class="session-date">${formatDateWithDay(s.date)}</span>
          </span>
          <span class="session-stats">${s.duration_min}m${s.rounds != null ? ` · ${s.rounds}r` : ''} · RPE ${s.rpe}</span>
        </div>
        ${s.main_focus ? `<div class="session-focus">${escapeHtml(s.main_focus)}</div>` : ''}
        <div class="session-badges">
          <span class="badge tabular">sRPE ${load}</span>
          ${goodCount ? `<span class="badge badge-good tabular">✓ ${goodCount}</span>` : ''}
          ${badCount ? `<span class="badge badge-bad tabular">✗ ${badCount}</span>` : ''}
          ${(s.confidence_entries || []).length ? `<span class="badge badge-accent tabular">${s.confidence_entries.length} rated</span>` : ''}
        </div>
      </button>
      ${bodyHtml}
    </article>
  `;
}

function updateLiveSrpe(container) {
  const el = container.querySelector('#srpe-live');
  if (el) {
    const val = Math.max(0, Math.round(Number(draft.duration_min) || 0)) * (Number(draft.rpe) || 0);
    el.textContent = String(val);
  }
}

function bindLogEvents(container, ctx) {
  // Keep accordion open state synced
  container.querySelector('#acc-takeaways')?.addEventListener('toggle', (e) => { draft.openTakeaways = e.target.open; });
  container.querySelector('#acc-confidence')?.addEventListener('toggle', (e) => { draft.openConfidence = e.target.open; });
  container.querySelector('#acc-notes')?.addEventListener('toggle', (e) => { draft.openNotes = e.target.open; });

  // Live input bindings without re-rendering
  container.querySelector('#log-date')?.addEventListener('change', (e) => { draft.date = e.target.value; });
  container.querySelector('#log-duration')?.addEventListener('input', (e) => {
    draft.duration_min = e.target.value;
    updateLiveSrpe(container);
  });
  container.querySelector('#log-rounds')?.addEventListener('input', (e) => { draft.rounds = e.target.value; });
  container.querySelector('#log-focus')?.addEventListener('input', (e) => { draft.main_focus = e.target.value; });
  container.querySelector('#log-notes')?.addEventListener('input', (e) => { draft.notes = e.target.value; });
  container.querySelector('#conf-title-input')?.addEventListener('input', (e) => { draft.confDraftTitle = e.target.value; });

  const addTakeawayFromInput = () => {
    const input = container.querySelector('#takeaway-input');
    const text = input?.value.trim();
    if (!text) return;
    draft.takeaways.push({
      id: uid(),
      list_type_id: draft.activeListTypeId,
      text,
      outcome: 'neutral'
    });
    draft.openTakeaways = true;
    renderLogView(container, ctx);
    container.querySelector('#takeaway-input')?.focus();
  };

  container.querySelector('#takeaway-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTakeawayFromInput();
    }
  });

  container.querySelector('#conf-title-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addConfFromDraft(container, ctx);
    }
  });

  container.onclick = async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'select-disc') {
      const id = btn.dataset.id;
      draft.discipline_id = id;
      state.ui.selectedDisciplineId = id;
      const disc = getDisciplineById(id);
      draft.activeListTypeId = disc?.list_types?.[0]?.id || '';
      if (!draft.id) setDefaultDiscipline(id);
      renderLogView(container, ctx);
    } else if (action === 'set-rpe') {
      draft.rpe = Number(btn.dataset.val);
      container.querySelectorAll('[data-action="set-rpe"]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.val) === draft.rpe);
      });
      const hint = container.querySelector('#rpe-hint');
      if (hint) hint.textContent = `${draft.rpe}/10 · ${RPE_HINTS[draft.rpe] || ''}`;
      updateLiveSrpe(container);
    } else if (action === 'set-duration') {
      draft.duration_min = Number(btn.dataset.val);
      const inp = container.querySelector('#log-duration');
      if (inp) inp.value = String(draft.duration_min);
      container.querySelectorAll('[data-action="set-duration"]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.val) === draft.duration_min);
      });
      updateLiveSrpe(container);
    } else if (action === 'select-lt') {
      draft.activeListTypeId = btn.dataset.id;
      draft.openTakeaways = true;
      renderLogView(container, ctx);
    } else if (action === 'add-takeaway') {
      addTakeawayFromInput();
    } else if (action === 'cycle-outcome') {
      const item = draft.takeaways.find((t) => t.id === btn.dataset.id);
      if (item) {
        item.outcome = OUTCOME_CYCLE[item.outcome] || 'good';
        btn.className = `outcome-btn is-${item.outcome}`;
        btn.innerHTML = outcomeIcon(item.outcome);
        btn.setAttribute('aria-label', outcomeLabel(item.outcome));
      }
    } else if (action === 'remove-takeaway') {
      draft.takeaways = draft.takeaways.filter((t) => t.id !== btn.dataset.id);
      renderLogView(container, ctx);
    } else if (action === 'set-conf-rating') {
      draft.confDraftRating = Number(btn.dataset.val);
      container.querySelectorAll('[data-action="set-conf-rating"]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.val) === draft.confDraftRating);
      });
      const addBtn = container.querySelector('[data-action="add-conf"]');
      if (addBtn) addBtn.innerHTML = `${icons.plus(15)} Add Confidence (${draft.confDraftRating}/10)`;
    } else if (action === 'add-conf') {
      addConfFromDraft(container, ctx);
    } else if (action === 'remove-conf') {
      draft.confidence_entries.splice(Number(btn.dataset.idx), 1);
      renderLogView(container, ctx);
    } else if (action === 'save-session') {
      const dur = Number(draft.duration_min);
      if (!dur || dur <= 0) {
        ctx.toast('Enter session duration in minutes.', true);
        container.querySelector('#log-duration')?.focus();
        return;
      }
      const wasEdit = Boolean(draft.id);
      const saved = await saveSession(draft);
      expandedSessionId = saved.id;
      draft = freshDraft(saved.discipline_id);
      ctx.toast(wasEdit ? 'Session updated' : `Saved · sRPE ${saved.srpe_load}`);
      ctx.updateBackupDot();
      renderLogView(container, ctx);
    } else if (action === 'cancel-edit') {
      draft = freshDraft(state.ui.selectedDisciplineId);
      renderLogView(container, ctx);
    } else if (action === 'filter-hist') {
      state.ui.historyFilter = btn.dataset.val;
      renderLogView(container, ctx);
    } else if (action === 'toggle-session') {
      const id = btn.dataset.id;
      confirmDeleteId = null;
      expandedSessionId = expandedSessionId === id ? null : id;
      renderLogView(container, ctx);
    } else if (action === 'copy-ai-session') {
      const s = state.sessions.find((x) => x.id === btn.dataset.id);
      if (!s) return;
      const md = formatSessionForAI(s, getDisciplineById(s.discipline_id));
      const ok = await copyTextToClipboard(md);
      ctx.toast(ok ? 'Copied coaching prompt' : 'Copy failed', !ok);
    } else if (action === 'edit-session') {
      const s = state.sessions.find((x) => x.id === btn.dataset.id);
      if (!s) return;
      const d = getDisciplineById(s.discipline_id);
      draft = {
        id: s.id,
        date: s.date,
        discipline_id: s.discipline_id,
        duration_min: s.duration_min,
        rounds: s.rounds ?? '',
        rpe: s.rpe,
        main_focus: s.main_focus || '',
        takeaways: structuredClone(s.takeaways || []),
        activeListTypeId: d?.list_types?.[0]?.id || '',
        confidence_entries: structuredClone(s.confidence_entries || []),
        confDraftTitle: '',
        confDraftRating: 6,
        notes: s.notes || '',
        openTakeaways: (s.takeaways || []).length > 0,
        openConfidence: (s.confidence_entries || []).length > 0,
        openNotes: Boolean(s.notes)
      };
      renderLogView(container, ctx);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'ask-delete-session') {
      confirmDeleteId = btn.dataset.id;
      renderLogView(container, ctx);
    } else if (action === 'confirm-delete-session') {
      await deleteSession(btn.dataset.id);
      confirmDeleteId = null;
      expandedSessionId = null;
      ctx.toast('Session deleted');
      renderLogView(container, ctx);
    }
  };
}

function addConfFromDraft(container, ctx) {
  const inp = container.querySelector('#conf-title-input');
  const title = (inp?.value ?? draft.confDraftTitle).trim();
  if (!title) return;
  draft.confidence_entries.push({
    technique_id: null,
    technique_title: title,
    rating: draft.confDraftRating
  });
  draft.confDraftTitle = '';
  draft.openConfidence = true;
  renderLogView(container, ctx);
  container.querySelector('#conf-title-input')?.focus();
}
