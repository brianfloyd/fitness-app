import { describe, it, expect } from '@jest/globals';
import {
  normalizeTime,
  timeToMinutes,
  isInQuietHours,
  shouldFireReminder,
  formatTimeInTimezone,
  formatDateInTimezone,
  REMINDER_CATCHUP_MINUTES,
} from './reminderSchedule.js';

describe('normalizeTime', () => {
  it('pads unpadded hours and keeps HH:MM', () => {
    expect(normalizeTime('7:00')).toBe('07:00');
    expect(normalizeTime('7:5')).toBe('07:05');
    expect(normalizeTime('07:00:00')).toBe('07:00');
    expect(normalizeTime('22:00')).toBe('22:00');
  });

  it('maps hour 24 midnight from hour12:false to 00:00', () => {
    expect(normalizeTime('24:00')).toBe('00:00');
    expect(normalizeTime('24:00:00')).toBe('00:00');
  });

  it('rejects invalid times', () => {
    expect(normalizeTime('')).toBe(null);
    expect(normalizeTime(null)).toBe(null);
    expect(normalizeTime('invalid')).toBe(null);
    expect(normalizeTime('24:30')).toBe(null);
    expect(normalizeTime('25:00')).toBe(null);
  });
});

describe('quiet hours', () => {
  const quietStart = '22:00';
  const quietEnd = '07:00';

  it('treats overnight quiet hours as [22:00, 07:00)', () => {
    expect(isInQuietHours('22:00', quietStart, quietEnd)).toBe(true);
    expect(isInQuietHours('00:00', quietStart, quietEnd)).toBe(true);
    expect(isInQuietHours('06:59', quietStart, quietEnd)).toBe(true);
    expect(isInQuietHours('07:00', quietStart, quietEnd)).toBe(false);
    expect(isInQuietHours('12:00', quietStart, quietEnd)).toBe(false);
    expect(isInQuietHours('21:59', quietStart, quietEnd)).toBe(false);
  });

  it('fires a 07:00 reminder when quiet hours end at 07:00', () => {
    expect(shouldFireReminder({
      currentTime: '07:00',
      reminderTime: '07:00',
      quietStart,
      quietEnd,
    })).toBe(true);
  });

  it('does not fire a reminder that is still inside quiet hours', () => {
    expect(shouldFireReminder({
      currentTime: '06:30',
      reminderTime: '06:30',
      quietStart,
      quietEnd,
    })).toBe(false);
  });
});

describe('catch-up window', () => {
  it(`sends when now is within ${REMINDER_CATCHUP_MINUTES} minutes after the reminder`, () => {
    expect(shouldFireReminder({
      currentTime: '07:30',
      reminderTime: '07:00',
      quietStart: '22:00',
      quietEnd: '07:00',
    })).toBe(true);
  });

  it('does not send before the reminder or after the window', () => {
    expect(shouldFireReminder({
      currentTime: '06:59',
      reminderTime: '07:00',
    })).toBe(false);
    expect(shouldFireReminder({
      currentTime: '07:31',
      reminderTime: '07:00',
      quietStart: '22:00',
      quietEnd: '07:00',
    })).toBe(false);
  });

  it('does not send again after it was sent today', () => {
    expect(shouldFireReminder({
      currentTime: '07:10',
      reminderTime: '07:00',
      alreadySent: true,
    })).toBe(false);
  });

  it('does not wrap a late reminder into the next morning', () => {
    expect(timeToMinutes('23:50')).toBe(23 * 60 + 50);
    expect(shouldFireReminder({
      currentTime: '00:10',
      reminderTime: '23:50',
      quietStart: '22:00',
      quietEnd: '07:00',
    })).toBe(false);
  });
});

describe('profile timezones and DST', () => {
  it('is 07:00 in America/Denver on both sides of DST', () => {
    // Jan 15 2026 14:00 UTC = 07:00 MST (UTC-7)
    expect(formatTimeInTimezone(new Date('2026-01-15T14:00:00Z'), 'America/Denver')).toBe('07:00');
    expect(formatDateInTimezone(new Date('2026-01-15T14:00:00Z'), 'America/Denver')).toBe('2026-01-15');
    // Jun 15 2026 13:00 UTC = 07:00 MDT (UTC-6)
    expect(formatTimeInTimezone(new Date('2026-06-15T13:00:00Z'), 'America/Denver')).toBe('07:00');
    expect(shouldFireReminder({
      currentTime: formatTimeInTimezone(new Date('2026-06-15T13:00:00Z'), 'America/Denver'),
      reminderTime: '07:00',
      quietStart: '22:00',
      quietEnd: '07:00',
    })).toBe(true);
  });

  it('skips the missing 02:00 hour on Denver spring forward (2026-03-08)', () => {
    // 08:30 UTC = 01:30 MST, before the jump
    expect(formatTimeInTimezone(new Date('2026-03-08T08:30:00Z'), 'America/Denver')).toBe('01:30');
    // 09:00 UTC is the transition instant: 02:00 MST becomes 03:00 MDT
    expect(formatTimeInTimezone(new Date('2026-03-08T09:00:00Z'), 'America/Denver')).toBe('03:00');
    expect(formatTimeInTimezone(new Date('2026-03-08T09:30:00Z'), 'America/Denver')).toBe('03:30');
  });

  it('is 07:00 in America/New_York in winter and summer', () => {
    // Nov 30 2026 12:00 UTC = 07:00 EST (UTC-5), after the fall-back
    const winterMorning = new Date('2026-11-30T12:00:00Z');
    expect(formatTimeInTimezone(winterMorning, 'America/New_York')).toBe('07:00');
    expect(formatDateInTimezone(winterMorning, 'America/New_York')).toBe('2026-11-30');
    expect(shouldFireReminder({
      currentTime: formatTimeInTimezone(winterMorning, 'America/New_York'),
      reminderTime: '7:00',
      quietStart: '22:00',
      quietEnd: '07:00',
    })).toBe(true);

    // Jun 15 2026 11:00 UTC = 07:00 EDT (UTC-4)
    const summerMorning = new Date('2026-06-15T11:00:00Z');
    expect(formatTimeInTimezone(summerMorning, 'America/New_York')).toBe('07:00');
    expect(shouldFireReminder({
      currentTime: formatTimeInTimezone(summerMorning, 'America/New_York'),
      reminderTime: '07:00',
      quietStart: '22:00',
      quietEnd: '07:00',
    })).toBe(true);
  });

  it('repeats the 01:00 hour on New York fall back (2026-11-01) without producing 24:xx', () => {
    // 05:30 UTC = 01:30 EDT, 06:30 UTC = 01:30 EST
    expect(formatTimeInTimezone(new Date('2026-11-01T05:30:00Z'), 'America/New_York')).toBe('01:30');
    expect(formatTimeInTimezone(new Date('2026-11-01T06:30:00Z'), 'America/New_York')).toBe('01:30');
    expect(formatTimeInTimezone(new Date('2026-01-15T05:00:00Z'), 'UTC')).toBe('05:00');
    expect(formatTimeInTimezone(new Date('2026-01-15T00:00:00Z'), 'UTC')).toBe('00:00');
  });
});
