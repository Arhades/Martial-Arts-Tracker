export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHttpUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractWikiLinks(md) {
  const links = [];
  const regex = /\[\[([^[\]\n]+?)\]\]/g;
  let match;
  while ((match = regex.exec(String(md || ''))) !== null) {
    const title = match[1].trim();
    if (title) links.push(title);
  }
  return links;
}

export function computeBacklinks(targetTechnique, allTechniques) {
  const targetNorm = targetTechnique.title.trim().toLowerCase();
  return allTechniques.filter((t) => {
    if (t.id === targetTechnique.id) return false;
    return extractWikiLinks(t.body_md).some((l) => l.toLowerCase() === targetNorm);
  });
}

function renderInline(escapedText, titleToId) {
  // Replace [[Wiki Links]] first (brackets are not escaped by escapeHtml)
  let out = escapedText.replace(/\[\[([^[\]\n]+?)\]\]/g, (_, rawTitle) => {
    const display = rawTitle.trim();
    const unescapedKey = display
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .toLowerCase();
    const id = titleToId.get(unescapedKey);
    if (id) {
      return `<button type="button" class="wiki-link resolved" data-wiki-id="${escapeHtml(id)}">${display}</button>`;
    }
    return `<button type="button" class="wiki-link unresolved" data-wiki-create="${display}">${display}</button>`;
  });

  // Inline code
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  // Bold
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  // Italic (single asterisk)
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  return out;
}

export function renderMarkdown(md, techniques = []) {
  const raw = String(md || '').replace(/\r\n/g, '\n');
  if (!raw.trim()) return '';

  const titleToId = new Map();
  for (const t of techniques) {
    titleToId.set(t.title.trim().toLowerCase(), t.id);
  }

  const lines = raw.split('\n');
  const html = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { html.push('</ul>'); inUl = false; }
    if (inOl) { html.push('</ol>'); inOl = false; }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }

    const escaped = escapeHtml(trimmed);

    if (/^###\s+/.test(escaped)) {
      closeLists();
      html.push(`<h3>${renderInline(escaped.replace(/^###\s+/, ''), titleToId)}</h3>`);
    } else if (/^##\s+/.test(escaped)) {
      closeLists();
      html.push(`<h2>${renderInline(escaped.replace(/^##\s+/, ''), titleToId)}</h2>`);
    } else if (/^#\s+/.test(escaped)) {
      closeLists();
      html.push(`<h1>${renderInline(escaped.replace(/^#\s+/, ''), titleToId)}</h1>`);
    } else if (/^[-*]\s+/.test(escaped)) {
      if (inOl) { html.push('</ol>'); inOl = false; }
      if (!inUl) { html.push('<ul>'); inUl = true; }
      html.push(`<li>${renderInline(escaped.replace(/^[-*]\s+/, ''), titleToId)}</li>`);
    } else if (/^\d+\.\s+/.test(escaped)) {
      if (inUl) { html.push('</ul>'); inUl = false; }
      if (!inOl) { html.push('<ol>'); inOl = true; }
      html.push(`<li>${renderInline(escaped.replace(/^\d+\.\s+/, ''), titleToId)}</li>`);
    } else {
      closeLists();
      html.push(`<p>${renderInline(escaped, titleToId)}</p>`);
    }
  }

  closeLists();
  return html.join('\n');
}
