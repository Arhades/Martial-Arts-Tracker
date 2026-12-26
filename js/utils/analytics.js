import { addDays, daysBetween, getLastNWeeks, getWeekRange, todayISO } from './dates.js';

export function computeWeeklySummary(sessions, mondayStr) {
  const { start, end } = getWeekRange(mondayStr);
  const weekSessions = sessions.filter((s) => s.date >= start && s.date <= end);

  let totalMinutes = 0;
  let totalLoad = 0;
  const byDiscipline = {};

  for (const s of weekSessions) {
    const mins = Number(s.duration_min) || 0;
    const load = Number(s.srpe_load ?? mins * (Number(s.rpe) || 0)) || 0;
    totalMinutes += mins;
    totalLoad += load;
    if (!byDiscipline[s.discipline_id]) {
      byDiscipline[s.discipline_id] = { count: 0, minutes: 0, load: 0 };
    }
    byDiscipline[s.discipline_id].count += 1;
    byDiscipline[s.discipline_id].minutes += mins;
    byDiscipline[s.discipline_id].load += load;
  }

  return {
    weekStart: start,
    weekEnd: end,
    sessionCount: weekSessions.length,
    totalMinutes,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    totalLoad,
    byDiscipline
  };
}

export function computeWeeklySrpeSeries(sessions, anchorMonday, weekCount = 8) {
  const mondays = getLastNWeeks(anchorMonday, weekCount);
  const series = mondays.map((monday) => {
    const summary = computeWeeklySummary(sessions, monday);
    return {
      weekStart: monday,
      totalLoad: summary.totalLoad,
      totalMinutes: summary.totalMinutes,
      sessionCount: summary.sessionCount,
      byDiscipline: summary.byDiscipline
    };
  });

  // Compute prior 4-week rolling average for each week (excluding current week)
  return series.map((pt, idx) => {
    const prior = series.slice(Math.max(0, idx - 4), idx).filter((p) => p.totalLoad > 0);
    const rollingAvg = prior.length >= 2
      ? Math.round(prior.reduce((sum, p) => sum + p.totalLoad, 0) / prior.length)
      : null;
    return { ...pt, rollingAvg };
  });
}

/**
 * Computes weekly frequency targets per active discipline with optional
 * 1-week NON-COMPOUNDING carryover plus manual +/- adjustment.
 *
 * Carryover rule:
 * - Strictly looks only at the immediately preceding week's base target minus
 *   completed sessions (clamped to >= 0). Previous week's carryover is NEVER
 *   included, so missed debt can never compound across multiple weeks.
 * - If the user has NO sessions strictly before `mondayStr`, carryover is 0
 *   so first-week users start clean with no false debt.
 */
export function computeWeeklyTargets(disciplines, sessions, targetAdjustments, mondayStr) {
  const { start, end } = getWeekRange(mondayStr);
  const prevStart = addDays(start, -7);
  const prevEnd = addDays(start, -1);

  const hasAnyPriorSession = sessions.some((s) => s.date < start);

  return disciplines
    .filter((d) => !d.archived)
    .map((disc) => {
      const baseTarget = Math.max(0, Number(disc.weekly_target) || 0);
      const completed = sessions.filter(
        (s) => s.discipline_id === disc.id && s.date >= start && s.date <= end
      ).length;

      let carryover = 0;
      if (disc.carryover_enabled && hasAnyPriorSession && baseTarget > 0) {
        const prevCompleted = sessions.filter(
          (s) => s.discipline_id === disc.id && s.date >= prevStart && s.date <= prevEnd
        ).length;
        carryover = Math.max(0, baseTarget - prevCompleted);
      }

      const adjRecord = targetAdjustments.find(
        (a) => a.week_start === start && a.discipline_id === disc.id
      );
      const adjustment = adjRecord ? Number(adjRecord.delta) || 0 : 0;
      const effectiveTarget = Math.max(0, baseTarget + carryover + adjustment);

      return {
        discipline: disc,
        baseTarget,
        carryover,
        adjustment,
        effectiveTarget,
        completed,
        ratio: effectiveTarget > 0 ? Math.min(1, completed / effectiveTarget) : (completed > 0 ? 1 : 0)
      };
    });
}

/**
 * Transparent rule-based deload / overtraining watch.
 * Rules:
 * 1. Weekly sRPE load >= 1.3x prior 4-week average (when >= 2 prior weeks have load).
 * 2. Latest readiness <= 3 (within last 2 days) OR avg of last 3 logged days (within last 7 days) <= 4.5.
 * 3. Any active niggle with severity >= 4.
 */
export function computeDeloadSignals(sessions, readinessLogs, niggles, anchorMonday, referenceToday = todayISO()) {
  const reasons = [];

  // Rule 1: sRPE spike vs prior 4-week average
  const series = computeWeeklySrpeSeries(sessions, anchorMonday, 5);
  const current = series[series.length - 1];
  const priorNonZero = series.slice(0, 4).filter((w) => w.totalLoad > 0);
  if (priorNonZero.length >= 2 && current.totalLoad > 0) {
    const avg = priorNonZero.reduce((sum, w) => sum + w.totalLoad, 0) / priorNonZero.length;
    if (avg > 0 && current.totalLoad >= avg * 1.3) {
      const pct = Math.round(((current.totalLoad - avg) / avg) * 100);
      reasons.push({
        type: 'load_spike',
        message: `Weekly sRPE load (${current.totalLoad}) is +${pct}% above your prior ${priorNonZero.length}-week average (${Math.round(avg)}).`
      });
    }
  }

  // Rule 2: Readiness drop
  const sortedLogs = [...readinessLogs].sort((a, b) => b.date.localeCompare(a.date));
  const recent7 = sortedLogs.filter((r) => {
    const diff = daysBetween(r.date, referenceToday);
    return diff >= 0 && diff <= 7;
  });
  const latest = sortedLogs[0];
  if (latest) {
    const age = daysBetween(latest.date, referenceToday);
    if (age >= 0 && age <= 2 && Number(latest.readiness) <= 3) {
      reasons.push({
        type: 'readiness_low',
        message: `Latest readiness is ${latest.readiness}/10 (${latest.date}). Consider a lighter technical session.`
      });
    } else if (recent7.length >= 3) {
      const last3 = recent7.slice(0, 3);
      const avg3 = last3.reduce((sum, r) => sum + Number(r.readiness), 0) / 3;
      if (avg3 <= 4.5) {
        reasons.push({
          type: 'readiness_trend',
          message: `3-day average readiness is ${avg3.toFixed(1)}/10 (threshold ≤ 4.5). Recovery may be lagging.`
        });
      }
    }
  }

  // Rule 3: High-severity active niggle
  const severeNiggles = niggles.filter((n) => n.status === 'active' && Number(n.severity) >= 4);
  if (severeNiggles.length > 0) {
    const labels = severeNiggles.map((n) => `${n.side !== 'Center' ? n.side + ' ' : ''}${n.area} (sev ${n.severity}/5)`);
    reasons.push({
      type: 'niggle_severe',
      message: `Active high-severity niggle: ${labels.join(', ')}. Protect it or modify sparring.`
    });
  }

  return {
    triggered: reasons.length > 0,
    reasons
  };
}

export function listTrackedConfidenceTechniques(sessions, techniques) {
  const map = new Map();
  const byId = new Map(techniques.map((t) => [t.id, t]));

  for (const s of sessions) {
    for (const c of s.confidence_entries || []) {
      const linked = c.technique_id ? byId.get(c.technique_id) : null;
      const key = linked ? `id:${linked.id}` : `title:${c.technique_title.trim().toLowerCase()}`;
      const label = linked ? linked.title : c.technique_title.trim();
      if (!label) continue;
      if (!map.has(key)) {
        map.set(key, { key, label, count: 0, latestDate: s.date, latestRating: c.rating });
      }
      const entry = map.get(key);
      entry.count += 1;
      if (s.date >= entry.latestDate) {
        entry.latestDate = s.date;
        entry.latestRating = c.rating;
      }
    }
  }

  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function computeConfidenceSeries(sessions, techniqueKey) {
  if (!techniqueKey) return [];
  const points = [];
  const isId = techniqueKey.startsWith('id:');
  const target = isId ? techniqueKey.slice(3) : techniqueKey.slice(6);

  const ascSessions = [...sessions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.created_at || '').localeCompare(b.created_at || '');
  });

  for (const s of ascSessions) {
    for (const c of s.confidence_entries || []) {
      const match = isId
        ? c.technique_id === target
        : (!c.technique_id && c.technique_title.trim().toLowerCase() === target);
      if (match) {
        points.push({ date: s.date, rating: Number(c.rating) || 1 });
      }
    }
  }
  return points;
}

export function getLatestConfidenceMap(sessions) {
  const map = new Map();
  const asc = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of asc) {
    for (const c of s.confidence_entries || []) {
      if (c.technique_id) {
        map.set(c.technique_id, { rating: c.rating, date: s.date });
      }
      const titleKey = `title:${c.technique_title.trim().toLowerCase()}`;
      map.set(titleKey, { rating: c.rating, date: s.date });
    }
  }
  return map;
}
