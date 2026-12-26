const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatISO(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

export function parseISO(isoStr) {
  const [y, m, d] = String(isoStr).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function todayISO() {
  return formatISO(new Date());
}

export function addDays(isoStr, days) {
  const d = parseISO(isoStr);
  d.setDate(d.getDate() + days);
  return formatISO(d);
}

export function getMondayOfWeek(isoStr) {
  const d = parseISO(isoStr);
  const day = d.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatISO(d);
}

export function getWeekRange(mondayStr) {
  const start = getMondayOfWeek(mondayStr);
  const end = addDays(start, 6);
  return { start, end };
}

export function getLastNWeeks(anchorMonday, count = 8) {
  const anchor = getMondayOfWeek(anchorMonday);
  const weeks = [];
  for (let i = count - 1; i >= 0; i--) {
    weeks.push(addDays(anchor, -7 * i));
  }
  return weeks;
}

export function formatShortDate(isoStr) {
  if (!isoStr) return '';
  const d = parseISO(isoStr);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatDateWithDay(isoStr) {
  if (!isoStr) return '';
  const d = parseISO(isoStr);
  return `${DOW[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatWeekLabel(mondayStr) {
  const { start, end } = getWeekRange(mondayStr);
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

export function formatShortDow(isoStr) {
  const d = parseISO(isoStr);
  return DOW[d.getDay()].slice(0, 2);
}

export function daysBetween(startIso, endIso) {
  const a = parseISO(startIso).getTime();
  const b = parseISO(endIso).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function formatTimestampForFilename(date = new Date()) {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
  );
}
