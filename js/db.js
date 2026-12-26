export const DB_NAME = 'matlog_db';
export const DB_VERSION = 1;
export const SCHEMA_VERSION = 1;

export const STORE_NAMES = [
  'disciplines',
  'sessions',
  'technique_categories',
  'techniques',
  'readiness_logs',
  'niggles',
  'target_adjustments',
  'meta'
];

export const DEFAULT_DISCIPLINES = [
  {
    id: 'bjj-gi',
    name: 'BJJ (Gi)',
    short_name: 'Gi',
    color: '#60a5fa',
    list_types: [
      { id: 'positions', label: 'Positions' },
      { id: 'submissions', label: 'Submissions' },
      { id: 'sweeps', label: 'Sweeps' },
      { id: 'escapes', label: 'Escapes' }
    ],
    weekly_target: 2,
    carryover_enabled: true,
    archived: false,
    order: 0
  },
  {
    id: 'bjj-nogi',
    name: 'BJJ (No-Gi)',
    short_name: 'No-Gi',
    color: '#a78bfa',
    list_types: [
      { id: 'positions', label: 'Positions' },
      { id: 'submissions', label: 'Submissions' },
      { id: 'sweeps', label: 'Sweeps' },
      { id: 'escapes', label: 'Escapes' }
    ],
    weekly_target: 2,
    carryover_enabled: true,
    archived: false,
    order: 1
  },
  {
    id: 'judo',
    name: 'Judo',
    short_name: 'Judo',
    color: '#f59e0b',
    list_types: [
      { id: 'throws', label: 'Throws / Takedowns' },
      { id: 'submissions', label: 'Submissions' },
      { id: 'positions', label: 'Positions' },
      { id: 'escapes', label: 'Escapes' }
    ],
    weekly_target: 1,
    carryover_enabled: true,
    archived: false,
    order: 2
  },
  {
    id: 'muay-thai',
    name: 'Muay Thai',
    short_name: 'MT',
    color: '#f43f5e',
    list_types: [
      { id: 'techniques', label: 'Techniques' },
      { id: 'combos', label: 'Combos' },
      { id: 'defense', label: 'Defense' }
    ],
    weekly_target: 2,
    carryover_enabled: true,
    archived: false,
    order: 3
  },
  {
    id: 'mma',
    name: 'MMA',
    short_name: 'MMA',
    color: '#34d399',
    list_types: [
      { id: 'striking', label: 'Striking' },
      { id: 'takedowns-cage', label: 'Takedowns / Cage' },
      { id: 'grappling', label: 'Grappling' },
      { id: 'defense', label: 'Defense' }
    ],
    weekly_target: 1,
    carryover_enabled: true,
    archived: false,
    order: 4
  }
];

export const DEFAULT_CATEGORIES = [
  { id: 'movement-escapes', name: 'Movement sets / Escapes & Passing', order: 0 },
  { id: 'subs-dominant', name: 'Submissions / Dominant positions', order: 1 },
  { id: 'standup-striking', name: 'Stand-up / Takedowns & Striking', order: 2 }
];

export const DEFAULT_META = {
  schema_version: SCHEMA_VERSION,
  theme: 'dark',
  last_export_at: null,
  sessions_since_export: 0,
  default_discipline_id: 'bjj-gi',
  seeded: true
};

export function uid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let dbPromise = null;

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('disciplines')) {
        const s = db.createObjectStore('disciplines', { keyPath: 'id' });
        s.createIndex('order', 'order', { unique: false });
      }

      if (!db.objectStoreNames.contains('sessions')) {
        const s = db.createObjectStore('sessions', { keyPath: 'id' });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('discipline_id', 'discipline_id', { unique: false });
        s.createIndex('discipline_date', ['discipline_id', 'date'], { unique: false });
      }

      if (!db.objectStoreNames.contains('technique_categories')) {
        const s = db.createObjectStore('technique_categories', { keyPath: 'id' });
        s.createIndex('order', 'order', { unique: false });
      }

      if (!db.objectStoreNames.contains('techniques')) {
        const s = db.createObjectStore('techniques', { keyPath: 'id' });
        s.createIndex('title', 'title', { unique: false });
        s.createIndex('discipline_id', 'discipline_id', { unique: false });
        s.createIndex('category_id', 'category_id', { unique: false });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('updated_at', 'updated_at', { unique: false });
      }

      if (!db.objectStoreNames.contains('readiness_logs')) {
        db.createObjectStore('readiness_logs', { keyPath: 'date' });
      }

      if (!db.objectStoreNames.contains('niggles')) {
        const s = db.createObjectStore('niggles', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('started_date', 'started_date', { unique: false });
      }

      if (!db.objectStoreNames.contains('target_adjustments')) {
        const s = db.createObjectStore('target_adjustments', { keyPath: 'id' });
        s.createIndex('week_start', 'week_start', { unique: false });
        s.createIndex('discipline_id', 'discipline_id', { unique: false });
      }

      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

export async function getAll(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return reqToPromise(tx.objectStore(storeName).getAll());
}

export async function getById(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return reqToPromise(tx.objectStore(storeName).get(key));
}

export async function put(storeName, value) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await txDone(tx);
  return value;
}

export async function putMany(storeName, values) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const val of values) {
    store.put(val);
  }
  await txDone(tx);
}

export async function deleteById(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await txDone(tx);
}

export async function getMeta(key, fallback = undefined) {
  const row = await getById('meta', key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await put('meta', { key, value });
  return value;
}

export async function getAllMeta() {
  const rows = await getAll('meta');
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export async function seedIfEmpty() {
  const [alreadySeeded, existingDiscs, existingCats] = await Promise.all([
    getMeta('seeded', false),
    getAll('disciplines'),
    getAll('technique_categories')
  ]);
  if (alreadySeeded && existingDiscs.length > 0 && existingCats.length > 0) return;

  const db = await openDB();
  const tx = db.transaction(['disciplines', 'technique_categories', 'meta'], 'readwrite');

  if (existingDiscs.length === 0) {
    const discStore = tx.objectStore('disciplines');
    for (const d of DEFAULT_DISCIPLINES) {
      discStore.put(structuredClone(d));
    }
  }

  if (existingCats.length === 0) {
    const catStore = tx.objectStore('technique_categories');
    for (const c of DEFAULT_CATEGORIES) {
      catStore.put(structuredClone(c));
    }
  }

  const metaStore = tx.objectStore('meta');
  for (const [key, value] of Object.entries(DEFAULT_META)) {
    metaStore.put({ key, value });
  }

  await txDone(tx);
}

export async function exportAllData() {
  const [
    disciplines,
    technique_categories,
    techniques,
    sessions,
    readiness_logs,
    niggles,
    target_adjustments,
    meta
  ] = await Promise.all([
    getAll('disciplines'),
    getAll('technique_categories'),
    getAll('techniques'),
    getAll('sessions'),
    getAll('readiness_logs'),
    getAll('niggles'),
    getAll('target_adjustments'),
    getAllMeta()
  ]);

  return {
    disciplines,
    technique_categories,
    techniques,
    sessions,
    readiness_logs,
    niggles,
    target_adjustments,
    meta: { ...DEFAULT_META, ...meta, schema_version: SCHEMA_VERSION }
  };
}

export async function replaceAllData(data) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAMES, 'readwrite');

  for (const name of STORE_NAMES) {
    tx.objectStore(name).clear();
  }

  const putArray = (storeName, items) => {
    const store = tx.objectStore(storeName);
    for (const item of items || []) {
      store.put(item);
    }
  };

  putArray('disciplines', data.disciplines);
  putArray('technique_categories', data.technique_categories);
  putArray('techniques', data.techniques);
  putArray('sessions', data.sessions);
  putArray('readiness_logs', data.readiness_logs);
  putArray('niggles', data.niggles);
  putArray('target_adjustments', data.target_adjustments);

  const metaObj = { ...DEFAULT_META, ...(data.meta || {}), schema_version: SCHEMA_VERSION, seeded: true };
  const metaStore = tx.objectStore('meta');
  for (const [key, value] of Object.entries(metaObj)) {
    metaStore.put({ key, value });
  }

  await txDone(tx);
}

export const dbApi = {
  SCHEMA_VERSION,
  uid,
  openDB,
  getAll,
  getById,
  put,
  putMany,
  deleteById,
  getMeta,
  setMeta,
  getAllMeta,
  seedIfEmpty,
  exportAllData,
  replaceAllData
};
