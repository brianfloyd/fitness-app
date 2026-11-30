/** Reminder scheduling helpers. Times are HH:MM in 00–23, compared in the profile timezone. */

export const REMINDER_CATCHUP_MINUTES = 30;

/**
 * Normalize a clock time to HH:MM (00–23).
 * hour12:false formatters can return "7:00" or "24:00" at midnight.
 */
export function normalizeTime(timeStr) {
  if (timeStr == null) return null;
  const raw = String(timeStr).trim();
  if (!raw) return null;
  const parts = raw.split(':');
  if (parts.length < 2) return null;
  let hour = parseInt(parts[0], 10);
  const minute = parseInt(parts[1], 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  if (minute < 0 || minute > 59) return null;
  if (hour === 24 && minute === 0) hour = 0;
  if (hour < 0 || hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function timeToMinutes(timeStr) {
  const normalized = normalizeTime(timeStr);
  if (!normalized) return null;
  const [h, m] = normalized.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Quiet hours are [start, end). A reminder at exactly quiet_hours_end is outside
 * quiet hours and is allowed to fire. Overnight ranges (22:00–07:00) wrap midnight.
 */
export function isInQuietHours(currentTime, quietStart, quietEnd) {
  const current = timeToMinutes(currentTime);
  const start = timeToMinutes(quietStart);
  const end = timeToMinutes(quietEnd);
  if (current === null || start === null || end === null) return false;
  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

/**
 * Fire when local time is at or after the reminder, within the catch-up window,
 * the reminder has not already been sent today, the weekday is allowed, and the
 * current minute is not inside quiet hours. The window does not cross midnight:
 * a missed reminder is only caught up on the same local date.
 */
export function shouldFireReminder({
  currentTime,
  reminderTime,
  quietStart = '22:00',
  quietEnd = '07:00',
  alreadySent = false,
  dayAllowed = true,
  windowMinutes = REMINDER_CATCHUP_MINUTES,
} = {}) {
  if (!dayAllowed || alreadySent) return false;
  const current = timeToMinutes(currentTime);
  const reminder = timeToMinutes(reminderTime);
  if (current === null || reminder === null) return false;
  const delta = current - reminder;
  if (delta < 0 || delta > windowMinutes) return false;
  if (isInQuietHours(currentTime, quietStart, quietEnd)) return false;
  return true;
}

export function formatTimeInTimezone(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return normalizeTime(`${hour}:${minute}`);
}

export function formatDateInTimezone(date, timezone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function dayIndexInTimezone(date, timezone) {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
  }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name);
}
