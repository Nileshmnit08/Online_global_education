import { describe, expect, it } from 'vitest';
import {
  buildActivityQuery,
  buildOverviewQuery,
  dateRangeForPreset,
} from '@/lib/admin-dashboard';

describe('Super Admin Dashboard Helpers (EDU-ADMIN-002)', () => {
  it('computes deterministic date ranges for 7d, 30d, and 90d presets', () => {
    const fixedNow = new Date('2026-12-17T12:00:00Z');
    expect(dateRangeForPreset('7d', fixedNow)).toEqual({
      startDate: '2026-12-10',
      endDate: '2026-12-17',
    });
    expect(dateRangeForPreset('30d', fixedNow)).toEqual({
      startDate: '2026-11-17',
      endDate: '2026-12-17',
    });
    expect(dateRangeForPreset('90d', fixedNow)).toEqual({
      startDate: '2026-09-18',
      endDate: '2026-12-17',
    });
  });

  it('builds overview query with ISO timestamps, granularity, and timezone', () => {
    const url = buildOverviewQuery({
      startDate: '2026-12-01',
      endDate: '2026-12-17',
      granularity: 'weekly',
      timezone: 'Asia/Kolkata',
    });
    expect(url).toContain('/admin/dashboard/overview?');
    expect(url).toContain('startDate=2026-12-01T00%3A00%3A00.000Z');
    expect(url).toContain('endDate=2026-12-17T23%3A59%3A59.999Z');
    expect(url).toContain('granularity=weekly');
    expect(url).toContain('timezone=Asia%2FKolkata');
  });

  it('builds paginated activity query with clamped page >= 1', () => {
    expect(buildActivityQuery({ page: 0, limit: 8, category: 'authorization' })).toBe(
      '/admin/dashboard/activity?page=1&limit=8&category=authorization',
    );
    expect(buildActivityQuery({ page: 3, category: 'all' })).toBe(
      '/admin/dashboard/activity?page=3&limit=10&category=all',
    );
  });
});
