import { describe, expect, it, vi } from 'vitest';
import { AUTH_MODE, STUB_CONFIRM_MS, checkCall, requestCall, trialDaysLeft, trialEnd } from './auth';

describe('trial', () => {
  const start = new Date('2026-11-21T10:00:00Z');
  const end = trialEnd(start).toISOString();

  it('lasts 7 days', () => {
    expect(end).toBe('2026-11-28T10:00:00.000Z');
    expect(trialDaysLeft(end, start)).toBe(7);
  });

  it('rounds a partial day up and ends at zero', () => {
    expect(trialDaysLeft(end, new Date('2026-11-27T20:00:00Z'))).toBe(1);
    expect(trialDaysLeft(end, new Date('2026-11-28T10:00:00Z'))).toBe(0);
    expect(trialDaysLeft(end, new Date('2026-12-01T00:00:00Z'))).toBe(0);
  });
});

describe('call confirmation stub', () => {
  it('is pending until the "call" is made, then signs in once', async () => {
    expect(AUTH_MODE).toBe('stub');
    vi.useFakeTimers();
    try {
      const { requestId, phoneToCall } = await requestCall('+79123456789');
      expect(phoneToCall).toMatch(/^\+7\d{10}$/);
      expect((await checkCall(requestId, '+79123456789')).status).toBe('pending');
      vi.advanceTimersByTime(STUB_CONFIRM_MS);
      const r = await checkCall(requestId, '+79123456789');
      expect(r.status).toBe('verified');
      if (r.status === 'verified') expect(trialDaysLeft(r.session.trialEndsAt)).toBe(7);
      expect((await checkCall(requestId, '+79123456789')).status).toBe('expired');
    } finally {
      vi.useRealTimers();
    }
  });
});
