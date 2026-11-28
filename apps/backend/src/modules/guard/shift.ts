/** Duty-time maths in India time. Shifts are "HH:MM"–"HH:MM" and may cross midnight (e.g. 20:00–08:00). */
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const GRACE_MIN = 30;

function istParts(d: Date) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
  const parts = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, day: String(parts.weekday).slice(0, 3).toUpperCase() };
}
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
export const validTime = (t: string | null | undefined) => !!t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/**
 * The shift that is on now (with GRACE_MIN either side), or null. Checks today's shift and yesterday's (for shifts
 * that cross midnight). Returns the shift's end time, which is when a guard's session expires.
 */
export function currentShift(start: string | null, end: string | null, days: string | null, now = new Date()): { start: Date; end: Date } | null {
  if (!validTime(start) || !validTime(end)) return null;
  const allowed = (days || '').split(',').map((d) => d.trim().toUpperCase()).filter((d) => DAYS.includes(d));
  for (const offset of [0, -1]) {
    const base = new Date(now.getTime() + offset * 86400_000);
    const { date, day } = istParts(base);
    if (allowed.length && !allowed.includes(day)) continue;
    const s = at(date, start!);
    let e = at(date, end!);
    if (e <= s) e = new Date(e.getTime() + 86400_000);
    if (now.getTime() >= s.getTime() - GRACE_MIN * 60_000 && now.getTime() <= e.getTime() + GRACE_MIN * 60_000) return { start: s, end: e };
  }
  return null;
}

export const shiftLabel = (start: string | null, end: string | null, days: string | null) =>
  validTime(start) && validTime(end) ? `${start}–${end}${days ? ` (${days})` : ''}` : 'No duty time set';
