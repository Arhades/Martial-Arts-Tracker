const OUTCOME_MARK = { good: '✓', bad: '✗', neutral: '•' };
const STATUS_LABEL = {
  new: 'New',
  drilling: 'Drilling',
  sparring: 'Sparring',
  a_game: 'A-Game'
};

export function formatSessionForAI(session, discipline) {
  const discName = discipline ? discipline.name : session.discipline_id;
  const ltMap = new Map((discipline?.list_types || []).map((lt) => [lt.id, lt.label]));

  const lines = [
    `You are my martial arts coach. Review my training session below and give me 2-3 specific drills, tactical adjustments, or focus points for my next class.`,
    ``,
    `## Session: ${discName} — ${session.date}`,
    `- Duration: ${session.duration_min} min`,
    `- Rounds: ${session.rounds != null ? session.rounds : 'N/A'}`,
    `- RPE: ${session.rpe}/10`,
    `- sRPE Load: ${session.srpe_load ?? session.duration_min * session.rpe}`
  ];

  if (session.main_focus) {
    lines.push(`- Main Focus: ${session.main_focus}`);
  }

  const takeaways = session.takeaways || [];
  if (takeaways.length > 0) {
    lines.push('', '### Takeaways (✓ went right, ✗ caught me / fix, • neutral)');
    const grouped = new Map();
    for (const t of takeaways) {
      const label = ltMap.get(t.list_type_id) || 'General';
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label).push(t);
    }
    for (const [label, items] of grouped) {
      lines.push(`**${label}**`);
      for (const item of items) {
        lines.push(`- [${OUTCOME_MARK[item.outcome] || '•'}] ${item.text}`);
      }
    }
  }

  const conf = session.confidence_entries || [];
  if (conf.length > 0) {
    lines.push('', '### Technique Confidence');
    for (const c of conf) {
      lines.push(`- ${c.technique_title}: ${c.rating}/10`);
    }
  }

  if (session.notes) {
    lines.push('', '### Notes', session.notes);
  }

  return lines.join('\n');
}

export function formatTechniqueForAI(technique, category, discipline) {
  const lines = [
    `You are my martial arts coach. Help me sharpen my cues, troubleshoot common counters, and connect related techniques for the wiki entry below.`,
    ``,
    `## ${technique.title}`,
    `- Discipline: ${discipline ? discipline.name : (technique.discipline_id === 'all' ? 'All / Universal' : technique.discipline_id)}`,
    `- Category: ${category ? category.name : 'Uncategorized'}`,
    `- Position / Area: ${technique.position || '—'}`,
    `- Status: ${STATUS_LABEL[technique.status] || technique.status}`
  ];

  if (technique.ref_url) lines.push(`- Reference: ${technique.ref_url}`);
  if (technique.body_md) lines.push('', technique.body_md.trim());

  return lines.join('\n');
}

export function formatWikiForAI(techniques, categories, disciplines) {
  const discMap = new Map(disciplines.map((d) => [d.id, d.name]));
  const lines = [
    `You are my martial arts coach. Below is my personal technique wiki (${techniques.length} pages). Identify gaps in my gameplan, suggest high-leverage connections between techniques, and propose 1-2 focused sparring objectives.`,
    ``
  ];

  for (const cat of categories) {
    const items = techniques.filter((t) => t.category_id === cat.id);
    if (items.length === 0) continue;
    lines.push(`# ${cat.name}`, '');
    for (const t of items) {
      const disc = t.discipline_id === 'all' ? 'All' : (discMap.get(t.discipline_id) || t.discipline_id);
      lines.push(`## ${t.title}`);
      lines.push(`*${disc} · ${t.position || 'General'} · ${STATUS_LABEL[t.status] || t.status}*`);
      if (t.ref_url) lines.push(`Reference: ${t.ref_url}`);
      if (t.body_md && t.body_md.trim()) lines.push('', t.body_md.trim());
      lines.push('');
    }
  }

  return lines.join('\n').trim();
}

export async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }

  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}
