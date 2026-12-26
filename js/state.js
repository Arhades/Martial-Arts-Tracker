import { dbApi, DEFAULT_META, uid } from './db.js';
import { getMondayOfWeek, todayISO } from './utils/dates.js';

const listeners = new Set();
const saveListeners = new Set();

export const state = {
  disciplines: [],
  technique_categories: [],
  techniques: [],
  sessions: [],
  readiness_logs: [],
  niggles: [],
  target_adjustments: [],
  meta: { ...DEFAULT_META },
  ui: {
    activeTab: 'log',
    selectedDisciplineId: 'bjj-gi',
    selectedWeekMonday: getMondayOfWeek(todayISO()),
    editingSessionId: null,
    historyFilter: 'discipline', // 'discipline' | 'all'
    wikiSearch: '',
    wikiDiscipline: 'all',
    wikiCategory: 'all',
    wikiStatus: 'all',
    confidenceTechKey: ''
  }
};

function sortState() {
  state.disciplines.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  state.technique_categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  state.techniques.sort((a, b) => a.title.localeCompare(b.title));
  state.sessions.sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
  state.readiness_logs.sort((a, b) => b.date.localeCompare(a.date));
  state.niggles.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return (b.started_date || '').localeCompare(a.started_date || '');
  });
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onSave(fn) {
  saveListeners.add(fn);
  return () => saveListeners.delete(fn);
}

export function notify(reason = 'update') {
  for (const fn of listeners) {
    fn(state, reason);
  }
}

function emitSaved() {
  for (const fn of saveListeners) fn();
}

export function getActiveDisciplines() {
  return state.disciplines.filter((d) => !d.archived);
}

export function getDisciplineById(id) {
  return state.disciplines.find((d) => d.id === id) || null;
}

export function getCategoryById(id) {
  return state.technique_categories.find((c) => c.id === id) || null;
}

export function getTechniqueById(id) {
  return state.techniques.find((t) => t.id === id) || null;
}

export function getTechniqueByTitle(title) {
  const norm = String(title || '').trim().toLowerCase();
  if (!norm) return null;
  return state.techniques.find((t) => t.title.trim().toLowerCase() === norm) || null;
}

export async function loadAll() {
  const data = await dbApi.exportAllData();
  state.disciplines = data.disciplines || [];
  state.technique_categories = data.technique_categories || [];
  state.techniques = data.techniques || [];
  state.sessions = data.sessions || [];
  state.readiness_logs = data.readiness_logs || [];
  state.niggles = data.niggles || [];
  state.target_adjustments = data.target_adjustments || [];
  state.meta = { ...DEFAULT_META, ...(data.meta || {}) };
  sortState();

  const active = getActiveDisciplines();
  const preferred = state.meta.default_discipline_id;
  if (active.some((d) => d.id === preferred)) {
    state.ui.selectedDisciplineId = preferred;
  } else if (active.length > 0) {
    state.ui.selectedDisciplineId = active[0].id;
  }
  notify('load');
}

export async function setTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  await dbApi.setMeta('theme', next);
  state.meta.theme = next;
  emitSaved();
  notify('theme');
}

export async function setDefaultDiscipline(id) {
  await dbApi.setMeta('default_discipline_id', id);
  state.meta.default_discipline_id = id;
  emitSaved();
}

export function shouldRemindBackup() {
  const count = Number(state.meta.sessions_since_export || 0);
  if (state.sessions.length === 0 && state.techniques.length === 0) return false;
  if (count >= 10) return true;
  if (!state.meta.last_export_at) return state.sessions.length >= 5;
  const elapsedDays = (Date.now() - new Date(state.meta.last_export_at).getTime()) / (1000 * 60 * 60 * 24);
  return elapsedDays > 14;
}

export async function saveSession(input) {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const existing = isEdit ? state.sessions.find((s) => s.id === input.id) : null;

  const duration = Math.max(1, Math.round(Number(input.duration_min) || 0));
  const rpe = Math.min(10, Math.max(1, Math.round(Number(input.rpe) || 1)));
  const rounds = input.rounds === '' || input.rounds == null ? null : Math.max(0, Math.round(Number(input.rounds)));

  const record = {
    id: isEdit ? input.id : uid(),
    date: input.date || todayISO(),
    discipline_id: input.discipline_id,
    duration_min: duration,
    rounds,
    rpe,
    srpe_load: duration * rpe,
    main_focus: String(input.main_focus || '').trim(),
    takeaways: (input.takeaways || []).map((t) => ({
      id: t.id || uid(),
      list_type_id: t.list_type_id,
      text: String(t.text || '').trim(),
      outcome: ['good', 'bad', 'neutral'].includes(t.outcome) ? t.outcome : 'neutral'
    })).filter((t) => t.text.length > 0),
    confidence_entries: (input.confidence_entries || []).map((c) => {
      const matched = c.technique_id
        ? getTechniqueById(c.technique_id)
        : getTechniqueByTitle(c.technique_title);
      return {
        technique_id: matched ? matched.id : null,
        technique_title: matched ? matched.title : String(c.technique_title || '').trim(),
        rating: Math.min(10, Math.max(1, Math.round(Number(c.rating) || 5)))
      };
    }).filter((c) => c.technique_title.length > 0),
    notes: String(input.notes || '').trim(),
    created_at: existing?.created_at || now,
    updated_at: now
  };

  await dbApi.put('sessions', record);

  if (isEdit) {
    const idx = state.sessions.findIndex((s) => s.id === record.id);
    if (idx >= 0) state.sessions[idx] = record;
    else state.sessions.push(record);
  } else {
    state.sessions.push(record);
    const nextCount = Number(state.meta.sessions_since_export || 0) + 1;
    await dbApi.setMeta('sessions_since_export', nextCount);
    state.meta.sessions_since_export = nextCount;
  }

  sortState();
  emitSaved();
  notify('sessions');
  return record;
}

export async function deleteSession(id) {
  await dbApi.deleteById('sessions', id);
  state.sessions = state.sessions.filter((s) => s.id !== id);
  emitSaved();
  notify('sessions');
}

export async function saveTechnique(input) {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const existing = isEdit ? state.techniques.find((t) => t.id === input.id) : null;

  const record = {
    id: isEdit ? input.id : uid(),
    title: String(input.title || '').trim(),
    category_id: input.category_id || state.technique_categories[0]?.id || '',
    discipline_id: input.discipline_id || 'all',
    position: String(input.position || '').trim(),
    status: ['new', 'drilling', 'sparring', 'a_game'].includes(input.status) ? input.status : 'new',
    ref_url: String(input.ref_url || '').trim(),
    body_md: String(input.body_md || ''),
    created_at: existing?.created_at || now,
    updated_at: now
  };

  await dbApi.put('techniques', record);
  if (isEdit) {
    const idx = state.techniques.findIndex((t) => t.id === record.id);
    if (idx >= 0) state.techniques[idx] = record;
    else state.techniques.push(record);
  } else {
    state.techniques.push(record);
  }

  sortState();
  emitSaved();
  notify('techniques');
  return record;
}

export async function deleteTechnique(id) {
  await dbApi.deleteById('techniques', id);
  state.techniques = state.techniques.filter((t) => t.id !== id);
  emitSaved();
  notify('techniques');
}

export async function saveReadiness(input) {
  const date = input.date || todayISO();
  const record = {
    date,
    readiness: Math.min(10, Math.max(1, Math.round(Number(input.readiness) || 5))),
    soreness: Math.min(10, Math.max(1, Math.round(Number(input.soreness) || 5))),
    sleep_hours: input.sleep_hours === '' || input.sleep_hours == null
      ? null
      : Math.max(0, Math.min(24, Number(input.sleep_hours))),
    note: String(input.note || '').trim(),
    updated_at: new Date().toISOString()
  };

  await dbApi.put('readiness_logs', record);
  const idx = state.readiness_logs.findIndex((r) => r.date === date);
  if (idx >= 0) state.readiness_logs[idx] = record;
  else state.readiness_logs.push(record);

  sortState();
  emitSaved();
  notify('readiness');
  return record;
}

export async function saveNiggle(input) {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const existing = isEdit ? state.niggles.find((n) => n.id === input.id) : null;

  const status = input.status === 'resolved' ? 'resolved' : 'active';
  const record = {
    id: isEdit ? input.id : uid(),
    area: String(input.area || '').trim(),
    side: ['L', 'R', 'Both', 'Center'].includes(input.side) ? input.side : 'Center',
    severity: Math.min(5, Math.max(1, Math.round(Number(input.severity) || 2))),
    note: String(input.note || '').trim(),
    status,
    started_date: input.started_date || existing?.started_date || todayISO(),
    resolved_date: status === 'resolved' ? (input.resolved_date || existing?.resolved_date || todayISO()) : null,
    updated_at: now
  };

  await dbApi.put('niggles', record);
  const idx = state.niggles.findIndex((n) => n.id === record.id);
  if (idx >= 0) state.niggles[idx] = record;
  else state.niggles.push(record);

  sortState();
  emitSaved();
  notify('niggles');
  return record;
}

export async function resolveNiggle(id) {
  const n = state.niggles.find((x) => x.id === id);
  if (!n) return;
  return saveNiggle({ ...n, status: 'resolved', resolved_date: todayISO() });
}

export async function reopenNiggle(id) {
  const n = state.niggles.find((x) => x.id === id);
  if (!n) return;
  return saveNiggle({ ...n, status: 'active', resolved_date: null });
}

export async function deleteNiggle(id) {
  await dbApi.deleteById('niggles', id);
  state.niggles = state.niggles.filter((n) => n.id !== id);
  emitSaved();
  notify('niggles');
}

export async function adjustWeeklyTarget(weekStart, disciplineId, deltaChange) {
  const id = `${weekStart}_${disciplineId}`;
  const existing = state.target_adjustments.find((a) => a.id === id);
  const nextDelta = (existing?.delta || 0) + deltaChange;

  if (nextDelta === 0) {
    if (existing) {
      await dbApi.deleteById('target_adjustments', id);
      state.target_adjustments = state.target_adjustments.filter((a) => a.id !== id);
    }
  } else {
    const record = { id, week_start: weekStart, discipline_id: disciplineId, delta: nextDelta };
    await dbApi.put('target_adjustments', record);
    const idx = state.target_adjustments.findIndex((a) => a.id === id);
    if (idx >= 0) state.target_adjustments[idx] = record;
    else state.target_adjustments.push(record);
  }

  emitSaved();
  notify('targets');
}

export async function saveDiscipline(disc) {
  const isEdit = Boolean(disc.id && state.disciplines.some((d) => d.id === disc.id));
  const record = {
    id: disc.id || slugifyId(disc.name, state.disciplines.map((d) => d.id)),
    name: String(disc.name || '').trim(),
    short_name: String(disc.short_name || disc.name || '').trim().slice(0, 8),
    color: disc.color || '#60a5fa',
    list_types: (disc.list_types || []).map((lt) => ({
      id: lt.id || slugifyId(lt.label, []),
      label: String(lt.label || '').trim()
    })).filter((lt) => lt.label.length > 0),
    weekly_target: Math.max(0, Math.min(20, Math.round(Number(disc.weekly_target) || 0))),
    carryover_enabled: Boolean(disc.carryover_enabled),
    archived: Boolean(disc.archived),
    order: typeof disc.order === 'number' ? disc.order : state.disciplines.length
  };

  if (record.list_types.length === 0) {
    record.list_types = [{ id: 'notes', label: 'Key Points' }];
  }

  await dbApi.put('disciplines', record);
  if (isEdit) {
    const idx = state.disciplines.findIndex((d) => d.id === record.id);
    state.disciplines[idx] = record;
  } else {
    state.disciplines.push(record);
  }

  sortState();
  emitSaved();
  notify('disciplines');
  return record;
}

export async function reorderDiscipline(id, dir) {
  const idx = state.disciplines.findIndex((d) => d.id === id);
  const swapIdx = idx + dir;
  if (idx < 0 || swapIdx < 0 || swapIdx >= state.disciplines.length) return;
  const copy = [...state.disciplines];
  const tmp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = tmp;
  const updated = copy.map((d, i) => ({ ...d, order: i }));
  await dbApi.putMany('disciplines', updated);
  state.disciplines = updated;
  emitSaved();
  notify('disciplines');
}

export async function saveCategory(cat) {
  const isEdit = Boolean(cat.id && state.technique_categories.some((c) => c.id === cat.id));
  const record = {
    id: cat.id || slugifyId(cat.name, state.technique_categories.map((c) => c.id)),
    name: String(cat.name || '').trim(),
    order: typeof cat.order === 'number' ? cat.order : state.technique_categories.length
  };

  await dbApi.put('technique_categories', record);
  if (isEdit) {
    const idx = state.technique_categories.findIndex((c) => c.id === record.id);
    state.technique_categories[idx] = record;
  } else {
    state.technique_categories.push(record);
  }

  sortState();
  emitSaved();
  notify('categories');
  return record;
}

export async function reorderCategory(id, dir) {
  const idx = state.technique_categories.findIndex((c) => c.id === id);
  const swapIdx = idx + dir;
  if (idx < 0 || swapIdx < 0 || swapIdx >= state.technique_categories.length) return;
  const copy = [...state.technique_categories];
  const tmp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = tmp;
  const updated = copy.map((c, i) => ({ ...c, order: i }));
  await dbApi.putMany('technique_categories', updated);
  state.technique_categories = updated;
  emitSaved();
  notify('categories');
}

export async function deleteCategory(id) {
  if (state.technique_categories.length <= 1) return false;
  const fallback = state.technique_categories.find((c) => c.id !== id);
  const affected = state.techniques.filter((t) => t.category_id === id);
  if (affected.length > 0) {
    const reassigned = affected.map((t) => ({ ...t, category_id: fallback.id }));
    await dbApi.putMany('techniques', reassigned);
    state.techniques = state.techniques.map((t) =>
      t.category_id === id ? { ...t, category_id: fallback.id } : t
    );
  }
  await dbApi.deleteById('technique_categories', id);
  state.technique_categories = state.technique_categories.filter((c) => c.id !== id);
  sortState();
  emitSaved();
  notify('categories');
  return true;
}

function slugifyId(name, existingIds) {
  const base = String(name || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
  if (!existingIds.includes(base)) return base;
  let i = 2;
  while (existingIds.includes(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}
