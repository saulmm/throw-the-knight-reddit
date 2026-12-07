import { describe, expect, it } from 'vitest';
import { addDays, countStreak, dateLabel, dayNumber, dayOfYear, daysBetween, utcDay } from './days';

describe('days', () => {
  it('labels and numbers days in UTC', () => {
    expect(dateLabel('2026-11-14')).toBe('Sat 14 Nov');
    expect(dayNumber('2026-11-13', '2026-11-13')).toBe(1);
    expect(dayNumber('2026-12-01', '2026-11-13')).toBe(19);
    expect(dayNumber('2026-11-01', '2026-11-13')).toBe(1);
    expect(utcDay(new Date('2026-11-14T23:59:59-05:00'))).toBe('2026-11-15');
  });

  it('crosses month, year and leap day boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(dayOfYear('2026-01-01')).toBe(0);
    expect(dayOfYear('2028-12-31')).toBe(365);
  });
});

describe('countStreak', () => {
  const set = (...days: string[]) => (d: string) => days.includes(d);

  it('is 0 for a player who never played', () => {
    expect(countStreak('2026-11-14', set())).toBe(0);
  });

  it('counts back from today when today is played', () => {
    expect(countStreak('2026-11-14', set('2026-11-14', '2026-11-13', '2026-11-12', '2026-11-10'))).toBe(3);
  });

  it('counts from yesterday when today is not played yet', () => {
    expect(countStreak('2026-11-14', set('2026-11-13', '2026-11-12'))).toBe(2);
  });

  it('is 0 when neither today nor yesterday is played', () => {
    expect(countStreak('2026-11-14', set('2026-11-12', '2026-11-11'))).toBe(0);
  });

  it('continues across the year boundary', () => {
    expect(countStreak('2027-01-01', set('2027-01-01', '2026-12-31', '2026-12-30'))).toBe(3);
    expect(countStreak('2027-01-01', set('2026-12-31', '2026-12-30'))).toBe(2);
  });
});
