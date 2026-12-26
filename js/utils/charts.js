import { formatShortDate } from './dates.js';
import { escapeHtml } from './markdown.js';

export function renderSrpeBarChart(weeklySeries, disciplinesMap) {
  const W = 360;
  const H = 190;
  const padL = 38;
  const padR = 10;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const maxLoad = Math.max(
    400,
    ...weeklySeries.map((w) => w.totalLoad),
    ...weeklySeries.map((w) => w.rollingAvg || 0)
  );
  const niceMax = Math.ceil(maxLoad / 200) * 200;

  const step = innerW / weeklySeries.length;
  const barW = Math.min(28, step * 0.62);

  const yPos = (val) => padT + innerH - (val / niceMax) * innerH;

  // Gridlines
  const ticks = [0, Math.round(niceMax / 2), niceMax];
  const gridSvg = ticks.map((val) => {
    const y = yPos(val);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-width="1"/>
      <text x="${padL - 6}" y="${y + 3.5}" text-anchor="end" fill="var(--text-subtle)" font-size="9.5" style="font-variant-numeric:tabular-nums">${val}</text>
    `;
  }).join('');

  // Stacked bars
  const barsSvg = weeklySeries.map((w, i) => {
    const cx = padL + step * i + step / 2;
    const x = cx - barW / 2;
    let stackTop = padT + innerH;
    const rects = [];

    for (const [discId, info] of Object.entries(w.byDiscipline)) {
      const h = (info.load / niceMax) * innerH;
      if (h <= 0) continue;
      stackTop -= h;
      const color = disciplinesMap.get(discId)?.color || '#5b9cf6';
      rects.push(`<rect x="${x.toFixed(1)}" y="${stackTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, h).toFixed(1)}" rx="2" fill="${escapeHtml(color)}"/>`);
    }

    const label = formatShortDate(w.weekStart).replace(' ', '\u00A0');
    const isCurrent = i === weeklySeries.length - 1;
    const valLabel = w.totalLoad > 0 && isCurrent
      ? `<text x="${cx.toFixed(1)}" y="${Math.max(10, stackTop - 4).toFixed(1)}" text-anchor="middle" fill="var(--text)" font-size="9.5" font-weight="700" style="font-variant-numeric:tabular-nums">${w.totalLoad}</text>`
      : '';

    return `
      ${rects.join('')}
      ${valLabel}
      <text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="${isCurrent ? 'var(--text)' : 'var(--text-subtle)'}" font-size="8.5" font-weight="${isCurrent ? '700' : '500'}" style="font-variant-numeric:tabular-nums">${label}</text>
    `;
  }).join('');

  // Rolling 4-week average dashed polyline
  const avgPoints = weeklySeries
    .map((w, i) => (w.rollingAvg != null ? `${(padL + step * i + step / 2).toFixed(1)},${yPos(w.rollingAvg).toFixed(1)}` : null))
    .filter(Boolean);

  const avgLine = avgPoints.length >= 2
    ? `<polyline fill="none" stroke="var(--text-muted)" stroke-width="1.8" stroke-dasharray="4 3" points="${avgPoints.join(' ')}"/>`
    : '';

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly sRPE load chart over 8 weeks">${gridSvg}${barsSvg}${avgLine}</svg>`;
}

export function renderConfidenceLineChart(points) {
  const W = 360;
  const H = 165;
  const padL = 28;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const yPos = (val) => padT + innerH - ((val - 1) / 9) * innerH;
  const xPos = (idx) => (points.length <= 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW);

  const gridSvg = [1, 4, 7, 10].map((v) => {
    const y = yPos(v);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-width="1"/>
      <text x="${padL - 6}" y="${y + 3.5}" text-anchor="end" fill="var(--text-subtle)" font-size="9.5" style="font-variant-numeric:tabular-nums">${v}</text>
    `;
  }).join('');

  const coords = points.map((p, i) => ({ x: xPos(i), y: yPos(p.rating), p }));
  const line = coords.length >= 2
    ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')}"/>`
    : '';

  const dots = coords.map((c) => `
    <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.5"/>
  `).join('');

  const first = coords[0];
  const last = coords[coords.length - 1];
  const xLabels = coords.length === 1
    ? `<text x="${first.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--text-subtle)" font-size="9" style="font-variant-numeric:tabular-nums">${formatShortDate(first.p.date)}</text>`
    : `
      <text x="${first.x.toFixed(1)}" y="${H - 8}" text-anchor="start" fill="var(--text-subtle)" font-size="9" style="font-variant-numeric:tabular-nums">${formatShortDate(first.p.date)}</text>
      <text x="${last.x.toFixed(1)}" y="${H - 8}" text-anchor="end" fill="var(--text-subtle)" font-size="9" style="font-variant-numeric:tabular-nums">${formatShortDate(last.p.date)}</text>
    `;

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Technique confidence trend chart from 1 to 10">${gridSvg}${line}${dots}${xLabels}</svg>`;
}
