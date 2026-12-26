import { SCHEMA_VERSION } from '../db.js';
import { formatTimestampForFilename } from './dates.js';

export const APP_ID = 'matlog';

const ARRAY_STORES = [
  'disciplines',
  'technique_categories',
  'techniques',
  'sessions',
  'readiness_logs',
  'niggles',
  'target_adjustments'
];

export function buildExportEnvelope(data) {
  return {
    app: APP_ID,
    schema_version: SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    data
  };
}

export function validateImportPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Invalid JSON: expected an object at the root.' };
  }

  if (typeof payload.schema_version !== 'number') {
    return { ok: false, error: 'Missing numeric schema_version field.' };
  }

  if (payload.schema_version > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Backup schema_version (${payload.schema_version}) is newer than this app supports (${SCHEMA_VERSION}).`
    };
  }

  if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
    return { ok: false, error: 'Missing or invalid data object inside backup file.' };
  }

  for (const key of ARRAY_STORES) {
    const val = payload.data[key];
    if (val !== undefined && !Array.isArray(val)) {
      return { ok: false, error: `Invalid backup field: data.${key} must be an array.` };
    }
  }

  const normalized = {
    disciplines: payload.data.disciplines || [],
    technique_categories: payload.data.technique_categories || [],
    techniques: payload.data.techniques || [],
    sessions: payload.data.sessions || [],
    readiness_logs: payload.data.readiness_logs || [],
    niggles: payload.data.niggles || [],
    target_adjustments: payload.data.target_adjustments || [],
    meta: (payload.data.meta && typeof payload.data.meta === 'object' && !Array.isArray(payload.data.meta))
      ? payload.data.meta
      : {}
  };

  if (normalized.disciplines.length === 0) {
    return { ok: false, error: 'Backup contains zero disciplines. Import cancelled to prevent an unusable state.' };
  }

  return {
    ok: true,
    schema_version: payload.schema_version,
    exported_at: payload.exported_at || null,
    summary: {
      disciplines: normalized.disciplines.length,
      sessions: normalized.sessions.length,
      techniques: normalized.techniques.length,
      categories: normalized.technique_categories.length,
      readiness_logs: normalized.readiness_logs.length,
      niggles: normalized.niggles.length
    },
    data: normalized
  };
}

export function triggerJsonDownload(payload, filename) {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function exportBackup(dbApi) {
  const data = await dbApi.exportAllData();
  const envelope = buildExportEnvelope(data);
  const filename = `matlog-backup-${formatTimestampForFilename()}.json`;
  triggerJsonDownload(envelope, filename);
  const exportedAt = envelope.exported_at;
  await dbApi.setMeta('last_export_at', exportedAt);
  await dbApi.setMeta('sessions_since_export', 0);
  return { filename, exportedAt };
}

export async function importBackupWithSafety(dbApi, validatedData) {
  const current = await dbApi.exportAllData();
  const hasExisting =
    (current.sessions?.length || 0) > 0 ||
    (current.techniques?.length || 0) > 0 ||
    (current.readiness_logs?.length || 0) > 0 ||
    (current.niggles?.length || 0) > 0;

  let safetyFilename = null;
  if (hasExisting) {
    safetyFilename = `matlog-pre-import-${formatTimestampForFilename()}.json`;
    triggerJsonDownload(buildExportEnvelope(current), safetyFilename);
  }

  await dbApi.replaceAllData(validatedData);
  return { safetyFilename };
}
