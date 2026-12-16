// Date helpers. Pure. All calendar maths in UTC so DST never shifts a day.
const PAST_YEAR_GRACE_DAYS = 14;
const DAY_MS = 86400000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');

// The browser's local date as YYYY-MM-DD.
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// 'YYYY-MM-DD' if (y, m, d) is a real calendar date, else null.
export function makeDay(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const dayMs = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));

export function addDays(day, n) {
  const dt = new Date(dayMs(day) + n * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export const isBefore = (a, b) => dayMs(a) < dayMs(b);

// A date written without a year: this year, or next year when it is more than the grace period past.
function yearless(today, m, d) {
  const ty = +today.slice(0, 4);
  const thisYear = makeDay(ty, m, d);
  if (!thisYear) return null;
  if (dayMs(thisYear) < dayMs(today) - PAST_YEAR_GRACE_DAYS * DAY_MS) return makeDay(ty + 1, m, d);
  return thisYear;
}

// Turns what follows `due` / `deadline` into { day } (day is null for `none`) or { error }.
// Accepts M/D, M/D/YY, M/D/YYYY, today, tomorrow, none. `past` is true when the day is before today.
export function parseDateWord(word, today) {
  const t = word.trim().toLowerCase();
  if (t === 'none') return { day: null };
  let day = null;
  if (t === 'today') day = today;
  else if (t === 'tomorrow') day = addDays(today, 1);
  else {
    const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(t);
    if (m) {
      const mo = +m[1], d = +m[2];
      if (m[3] === undefined) day = yearless(today, mo, d);
      else day = makeDay(m[3].length === 2 ? 2000 + +m[3] : +m[3], mo, d);
    }
  }
  if (!day) return { error: `'${word.trim()}' is not a date` };
  return { day, past: isBefore(day, today) };
}

// 'Fri Dec 18'. The year is added when the day is more than YEAR_SHOWN_AFTER_DAYS from today (either way),
// so a year-less date that rolled a whole year ahead (12/1 typed on Dec 16) reads 'Wed Dec 1 2027'.
const YEAR_SHOWN_AFTER_DAYS = 182;
export function formatDay(day, today = localToday()) {
  if (!day) return 'none';
  const dt = new Date(dayMs(day));
  const base = `${WEEKDAYS[dt.getUTCDay()]} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
  const far = Math.abs(dayMs(day) - dayMs(today)) > YEAR_SHOWN_AFTER_DAYS * DAY_MS;
  return far ? `${base} ${dt.getUTCFullYear()}` : base;
}
