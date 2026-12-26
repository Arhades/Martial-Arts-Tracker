const BASE = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const icons = {
  check: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  x: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M18 6L6 18M6 6l12 12"/></svg>`,
  dot: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="4"/></svg>`,
  plus: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 5v14M5 12h14"/></svg>`,
  minus: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M5 12h14"/></svg>`,
  chevronRight: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M9 18l6-6-6-6"/></svg>`,
  chevronLeft: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M15 18l-6-6 6-6"/></svg>`,
  arrowLeft: (s = 18) => `<svg width="${s}" height="${s}" ${BASE}><path d="M19 12H5M11 18l-6-6 6-6"/></svg>`,
  arrowUp: (s = 15) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 19V5M6 11l6-6 6 6"/></svg>`,
  arrowDown: (s = 15) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 5v14M6 13l6 6 6-6"/></svg>`,
  copy: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  edit: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  trash: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`,
  external: (s = 15) => `<svg width="${s}" height="${s}" ${BASE}><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>`,
  alert: (s = 18) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>`,
  download: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
  upload: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M12 15V3m0 0l-4 4m4-4l4 4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
  search: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`,
  sun: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  moon: (s = 16) => `<svg width="${s}" height="${s}" ${BASE}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
  link: (s = 15) => `<svg width="${s}" height="${s}" ${BASE}><path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 5"/><path d="M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 0 0 7.1 7.1L13 19"/></svg>`
};
