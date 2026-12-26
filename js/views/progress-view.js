import {
  adjustWeeklyTarget,
  deleteNiggle,
  getDisciplineById,
  reopenNiggle,
  resolveNiggle,
  saveNiggle,
  saveReadiness,
  state
} from '../state.js';
import {
  computeConfidenceSeries,
  computeDeloadSignals,
  computeWeeklySrpeSeries,
  computeWeeklySummary,
  computeWeeklyTargets,
  listTrackedConfidenceTechniques
} from '../utils/analytics.js';
import { renderConfidenceLineChart, renderSrpeBarChart } from '../utils/charts.js';
import {
  addDays,
  formatShortDate,
  formatShortDow,
  formatWeekLabel,
  getMondayOfWeek,
  todayISO
} from '../utils/dates.js';
import { icons } from '../utils/icons.js';
import { escapeHtml } from '../utils/markdown.js';

const BODY_AREAS = ['Neck', 'Shoulder', 'Elbow', 'Wrist/Fingers', 'Ribs', 'Lower Back', 'Hip', 'Knee', 'Ankle'];
const SIDES = ['L', 'R', 'Both', 'Center'];

let readinessDraft = null;
let niggleFormOpen = false;
let niggleDraft = { area: 'Shoulder', side: 'R', severity: 3, note: '' };

function ensureReadinessDraft() {
  const today = todayISO();
  const existing = state.readiness_logs.find((r) => r.date === today);
  if (!readinessDraft || readinessDraft._date !== today) {
    readinessDraft = {
      _date: today,
      readiness: existing?.readiness ?? 7,
      soreness: existing?.soreness ?? 3,
      sleep_hours: existing?.sleep_hours ?? 7.5,
      note: existing?.note ?? ''
    };
  }
}

export function renderProgressView(container, ctx) {
  ensureReadinessDraft();

  const weekMon = state.ui.selectedWeekMonday;
  const currentMon = getMondayOfWeek(todayISO());
  const isThisWeek = weekMon === currentMon;
  const summary = computeWeeklySummary(state.sessions, weekMon);
  const targets = computeWeeklyTargets(state.disciplines, state.sessions, state.target_adjustments, weekMon);
  const srpeSeries = computeWeeklySrpeSeries(state.sessions, weekMon, 8);
  const deload = computeDeloadSignals(state.sessions, state.readiness_logs, state.niggles, currentMon, todayISO());
  const discMap = new Map(state.disciplines.map((d) => [d.id, d]));

  // Confidence trend selection
  const trackedTechs = listTrackedConfidenceTechniques(state.sessions, state.techniques);
  if (!trackedTechs.some((t) => t.key === state.ui.confidenceTechKey)) {
    state.ui.confidenceTechKey = trackedTechs[0]?.key || '';
  }
  const confPoints = computeConfidenceSeries(state.sessions, state.ui.confidenceTechKey);

  // Deload banner
  const alertHtml = deload.triggered ? `
    <aside class="alert-banner" role="alert">
      <span class="alert-icon">${icons.alert(20)}</span>
      <div>
        <div class="alert-title">Deload / Recovery Watch</div>
        <ul>${deload.reasons.map((r) => `<li>${escapeHtml(r.message)}</li>`).join('')}</ul>
      </div>
    </aside>
  ` : '';

  // Discipline breakdown chips
  const breakdownHtml = Object.entries(summary.byDiscipline).map(([id, info]) => {
    const d = getDisciplineById(id);
    const hrs = Math.round((info.minutes / 60) * 10) / 10;
    return `
      <span class="badge tabular">
        <span class="dot" style="--disc-color:${escapeHtml(d?.color || 'var(--accent)')}"></span>
        ${escapeHtml(d?.short_name || id)} · ${info.count} (${hrs}h)
      </span>
    `;
  }).join('');

  // Weekly targets
  const targetsHtml = targets.map((t) => {
    const metaBits = [];
    if (t.carryover > 0) metaBits.push(`+${t.carryover} carryover`);
    if (t.adjustment !== 0) metaBits.push(`${t.adjustment > 0 ? '+' : ''}${t.adjustment} adj`);
    const pct = Math.round(t.ratio * 100);
    return `
      <div class="target-row">
        <div class="target-head">
          <div class="target-name">
            <span class="dot" style="--disc-color:${escapeHtml(t.discipline.color)}"></span>
            <span>${escapeHtml(t.discipline.name)}</span>
            ${metaBits.length ? `<span class="xs subtle">(${metaBits.join(', ')})</span>` : ''}
          </div>
          <div class="target-controls">
            <button type="button" class="adj-btn" data-action="adj-target" data-disc="${escapeHtml(t.discipline.id)}" data-delta="-1" aria-label="Decrease target">−</button>
            <span class="target-count">${t.completed}/${t.effectiveTarget}</span>
            <button type="button" class="adj-btn" data-action="adj-target" data-disc="${escapeHtml(t.discipline.id)}" data-delta="1" aria-label="Increase target">+</button>
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="--disc-color:${escapeHtml(t.discipline.color)};width:${pct}%"></div>
        </div>
      </div>
    `;
  }).join('');

  // Chart legend (only active disciplines that appear in series)
  const usedDiscIds = new Set();
  for (const w of srpeSeries) {
    for (const id of Object.keys(w.byDiscipline)) usedDiscIds.add(id);
  }
  const legendHtml = [...usedDiscIds].map((id) => {
    const d = discMap.get(id);
    return `<span class="legend-item"><span class="dot" style="--disc-color:${escapeHtml(d?.color || '#5b9cf6')}"></span>${escapeHtml(d?.short_name || id)}</span>`;
  }).join('');

  // Last 7 days readiness strip
  const today = todayISO();
  const readByDate = new Map(state.readiness_logs.map((r) => [r.date, r]));
  const stripDays = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => {
    const log = readByDate.get(d);
    const valColor = !log ? 'var(--text-subtle)' : log.readiness <= 3 ? 'var(--bad)' : log.readiness <= 5 ? 'var(--warn)' : 'var(--good)';
    return `
      <div class="readiness-day" style="${d === today ? 'border-color:var(--accent)' : ''}">
        <div class="r-dow">${formatShortDow(d)}</div>
        <div class="r-val" style="color:${valColor}">${log ? log.readiness : '–'}</div>
      </div>
    `;
  }).join('');

  const todayLogged = readByDate.has(today);
  const readinessBtns = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `
    <button type="button" class="scale-btn ${Number(readinessDraft.readiness) === n ? (n <= 3 ? 'is-active-bad' : n <= 5 ? 'is-active-warn' : 'is-active-good') : ''}"
      style="min-height:36px;font-size:13px"
      data-action="set-readiness" data-val="${n}">${n}</button>
  `).join('');

  const sorenessBtns = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `
    <button type="button" class="scale-btn ${Number(readinessDraft.soreness) === n ? (n >= 7 ? 'is-active-bad' : 'is-active') : ''}"
      style="min-height:36px;font-size:13px"
      data-action="set-soreness" data-val="${n}">${n}</button>
  `).join('');

  // Niggles
  const activeNiggles = state.niggles.filter((n) => n.status === 'active');
  const resolvedNiggles = state.niggles.filter((n) => n.status === 'resolved');

  const niggleFormHtml = niggleFormOpen ? `
    <div style="display:flex;flex-direction:column;gap:10px;padding:10px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--bg)">
      <div class="pill-row pill-wrap">
        ${BODY_AREAS.map((a) => `
          <button type="button" class="pill pill-sm ${niggleDraft.area === a ? 'is-active' : ''}" data-action="niggle-area" data-val="${escapeHtml(a)}">${escapeHtml(a)}</button>
        `).join('')}
      </div>
      <input id="niggle-area-input" type="text" class="input" placeholder="Area" value="${escapeHtml(niggleDraft.area)}" />
      <div class="pill-row">
        ${SIDES.map((side) => `
          <button type="button" class="pill pill-sm ${niggleDraft.side === side ? 'is-active' : ''}" data-action="niggle-side" data-val="${side}">${side}</button>
        `).join('')}
      </div>
      <div class="field">
        <label>Severity (1 minor – 5 stop)</label>
        <div class="scale-bar scale-bar-5">
          ${[1, 2, 3, 4, 5].map((n) => `
            <button type="button" class="scale-btn ${Number(niggleDraft.severity) === n ? (n >= 4 ? 'is-active-bad' : 'is-active-warn') : ''}"
              data-action="niggle-sev" data-val="${n}">${n}</button>
          `).join('')}
        </div>
      </div>
      <input id="niggle-note-input" type="text" class="input" placeholder="Optional note (e.g. hurts on kimura defense)" value="${escapeHtml(niggleDraft.note)}" />
      <div class="btn-row">
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1" data-action="toggle-niggle-form">Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" style="flex:2;min-height:38px" data-action="save-niggle">Add Niggle</button>
      </div>
    </div>
  ` : '';

  const activeNigglesHtml = activeNiggles.length > 0
    ? activeNiggles.map((n) => `
      <div class="niggle-row">
        <div class="niggle-main">
          <div class="niggle-title">
            <span>${n.side !== 'Center' ? escapeHtml(n.side) + ' ' : ''}${escapeHtml(n.area)}</span>
            <span class="badge ${n.severity >= 4 ? 'badge-bad' : 'badge-warn'} tabular">Sev ${n.severity}/5</span>
          </div>
          <div class="xs subtle">${formatShortDate(n.started_date)}${n.note ? ` · ${escapeHtml(n.note)}` : ''}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="resolve-niggle" data-id="${escapeHtml(n.id)}">Resolve</button>
      </div>
    `).join('')
    : `<div class="xs subtle">No active niggles. Keep recovering well.</div>`;

  const resolvedHtml = resolvedNiggles.length > 0 ? `
    <details class="accordion">
      <summary>
        <span class="summary-left">
          <span class="summary-chevron">${icons.chevronRight(14)}</span>
          <span class="small">Resolved (${resolvedNiggles.length})</span>
        </span>
      </summary>
      <div class="accordion-body">
        ${resolvedNiggles.slice(0, 10).map((n) => `
          <div class="niggle-row">
            <div class="niggle-main">
              <div class="small">${n.side !== 'Center' ? escapeHtml(n.side) + ' ' : ''}${escapeHtml(n.area)} <span class="xs subtle">(Sev ${n.severity})</span></div>
              <div class="xs subtle">${formatShortDate(n.started_date)} → ${formatShortDate(n.resolved_date)}</div>
            </div>
            <div class="btn-row">
              <button type="button" class="btn btn-ghost btn-sm" data-action="reopen-niggle" data-id="${escapeHtml(n.id)}">Reopen</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="delete-niggle" data-id="${escapeHtml(n.id)}" aria-label="Delete">${icons.trash(14)}</button>
            </div>
          </div>
        `).join('')}
      </div>
    </details>
  ` : '';

  container.innerHTML = `
    ${alertHtml}

    <section class="card">
      <div class="week-nav">
        <button type="button" class="icon-btn" style="width:38px;height:38px" data-action="prev-week" aria-label="Previous week">${icons.chevronLeft(18)}</button>
        <div class="week-label">
          ${formatWeekLabel(weekMon)}
          ${isThisWeek ? `<span class="badge badge-accent" style="margin-left:6px">This Week</span>` : ''}
        </div>
        <button type="button" class="icon-btn" style="width:38px;height:38px" data-action="next-week" aria-label="Next week" ${isThisWeek ? 'disabled style="opacity:0.35;width:38px;height:38px"' : ''}>${icons.chevronRight(18)}</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-val">${summary.totalHours}h</div>
          <div class="kpi-lbl">Mat Time</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${summary.sessionCount}</div>
          <div class="kpi-lbl">Sessions</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${summary.totalLoad}</div>
          <div class="kpi-lbl">sRPE Load</div>
        </div>
      </div>

      ${breakdownHtml ? `<div class="btn-row">${breakdownHtml}</div>` : ''}
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Weekly Targets</h2>
        <span class="xs subtle">1-wk non-compounding</span>
      </div>
      <div class="target-list">${targetsHtml}</div>
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Weekly sRPE Load (8 Weeks)</h2>
      </div>
      <div class="chart-wrap">${renderSrpeBarChart(srpeSeries, discMap)}</div>
      <div class="chart-legend">
        ${legendHtml}
        <span class="legend-item"><span class="legend-line"></span>4-wk avg</span>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Technique Confidence</h2>
      </div>
      ${trackedTechs.length > 0 ? `
        <select id="conf-tech-select" class="select" aria-label="Select technique">
          ${trackedTechs.map((t) => `
            <option value="${escapeHtml(t.key)}" ${t.key === state.ui.confidenceTechKey ? 'selected' : ''}>
              ${escapeHtml(t.label)} (${t.latestRating}/10 · ${t.count} logs)
            </option>
          `).join('')}
        </select>
        <div class="chart-wrap">${renderConfidenceLineChart(confPoints)}</div>
      ` : `<div class="xs subtle">Add confidence ratings (1–10) inside any session to chart progress here.</div>`}
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Daily Readiness</h2>
        ${todayLogged ? `<span class="badge badge-good tabular">Today: ${readByDate.get(today).readiness}/10</span>` : `<span class="xs subtle">Not logged today</span>`}
      </div>
      <div class="readiness-strip">${stripDays}</div>
      <details class="accordion" ${todayLogged ? '' : 'open'}>
        <summary>
          <span class="summary-left">
            <span class="summary-chevron">${icons.chevronRight(14)}</span>
            <span>${todayLogged ? 'Update today\'s check-in' : 'Log today\'s check-in'}</span>
          </span>
        </summary>
        <div class="accordion-body">
          <div class="field">
            <div style="display:flex;justify-content:space-between">
              <label>Readiness (1 low – 10 fresh)</label>
              <span class="xs muted tabular">${readinessDraft.readiness}/10</span>
            </div>
            <div class="scale-bar">${readinessBtns}</div>
          </div>
          <div class="field">
            <div style="display:flex;justify-content:space-between">
              <label>Soreness (1 fresh – 10 wrecked)</label>
              <span class="xs muted tabular">${readinessDraft.soreness}/10</span>
            </div>
            <div class="scale-bar">${sorenessBtns}</div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="read-sleep">Sleep (hours)</label>
              <input id="read-sleep" type="number" step="0.5" min="0" max="24" inputmode="decimal" class="input tabular" value="${escapeHtml(readinessDraft.sleep_hours)}" />
            </div>
            <div class="field">
              <label for="read-note">Note</label>
              <input id="read-note" type="text" class="input" placeholder="Travel, stress..." value="${escapeHtml(readinessDraft.note)}" />
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" style="min-height:42px" data-action="save-readiness">
            ${icons.check(15)} Save Check-in
          </button>
        </div>
      </details>
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Active Niggles (${activeNiggles.length})</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-niggle-form">
          ${niggleFormOpen ? icons.x(14) : icons.plus(14)} ${niggleFormOpen ? 'Close' : 'Add'}
        </button>
      </div>
      ${niggleFormHtml}
      <div class="takeaway-list">${activeNigglesHtml}</div>
      ${resolvedHtml}
    </section>
  `;

  bindProgressEvents(container, ctx, currentMon);
}

function bindProgressEvents(container, ctx, currentMon) {
  container.querySelector('#conf-tech-select')?.addEventListener('change', (e) => {
    state.ui.confidenceTechKey = e.target.value;
    renderProgressView(container, ctx);
  });

  container.querySelector('#read-sleep')?.addEventListener('input', (e) => { readinessDraft.sleep_hours = e.target.value; });
  container.querySelector('#read-note')?.addEventListener('input', (e) => { readinessDraft.note = e.target.value; });
  container.querySelector('#niggle-area-input')?.addEventListener('input', (e) => { niggleDraft.area = e.target.value; });
  container.querySelector('#niggle-note-input')?.addEventListener('input', (e) => { niggleDraft.note = e.target.value; });

  container.onclick = async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'prev-week') {
      state.ui.selectedWeekMonday = addDays(state.ui.selectedWeekMonday, -7);
      renderProgressView(container, ctx);
    } else if (action === 'next-week') {
      const next = addDays(state.ui.selectedWeekMonday, 7);
      if (next <= currentMon) {
        state.ui.selectedWeekMonday = next;
        renderProgressView(container, ctx);
      }
    } else if (action === 'adj-target') {
      await adjustWeeklyTarget(state.ui.selectedWeekMonday, btn.dataset.disc, Number(btn.dataset.delta));
      renderProgressView(container, ctx);
    } else if (action === 'set-readiness') {
      readinessDraft.readiness = Number(btn.dataset.val);
      renderProgressView(container, ctx);
    } else if (action === 'set-soreness') {
      readinessDraft.soreness = Number(btn.dataset.val);
      renderProgressView(container, ctx);
    } else if (action === 'save-readiness') {
      await saveReadiness({
        date: todayISO(),
        readiness: readinessDraft.readiness,
        soreness: readinessDraft.soreness,
        sleep_hours: readinessDraft.sleep_hours,
        note: readinessDraft.note
      });
      ctx.toast('Readiness saved');
      renderProgressView(container, ctx);
    } else if (action === 'toggle-niggle-form') {
      niggleFormOpen = !niggleFormOpen;
      renderProgressView(container, ctx);
    } else if (action === 'niggle-area') {
      niggleDraft.area = btn.dataset.val;
      renderProgressView(container, ctx);
    } else if (action === 'niggle-side') {
      niggleDraft.side = btn.dataset.val;
      renderProgressView(container, ctx);
    } else if (action === 'niggle-sev') {
      niggleDraft.severity = Number(btn.dataset.val);
      renderProgressView(container, ctx);
    } else if (action === 'save-niggle') {
      if (!niggleDraft.area.trim()) {
        ctx.toast('Enter a body area.', true);
        return;
      }
      await saveNiggle(niggleDraft);
      niggleDraft = { area: 'Shoulder', side: 'R', severity: 3, note: '' };
      niggleFormOpen = false;
      ctx.toast('Niggle logged');
      renderProgressView(container, ctx);
    } else if (action === 'resolve-niggle') {
      await resolveNiggle(btn.dataset.id);
      ctx.toast('Marked resolved');
      renderProgressView(container, ctx);
    } else if (action === 'reopen-niggle') {
      await reopenNiggle(btn.dataset.id);
      renderProgressView(container, ctx);
    } else if (action === 'delete-niggle') {
      await deleteNiggle(btn.dataset.id);
      ctx.toast('Niggle deleted');
      renderProgressView(container, ctx);
    }
  };
}
