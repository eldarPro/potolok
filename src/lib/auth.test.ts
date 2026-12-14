import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_MODE, STUB_CALL_CODE, STUB_CONFIRM_MS, STUB_SMS_AFTER_S, STUB_SMS_CODE,
  firstChannel, nextChannel, pollCode, requestCode, toStatus, trialDaysLeft, trialEnd, verifyCode,
} from './auth';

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

describe('sign-in stub walks every channel', () => {
  const RU = '+79123456789';
  const UA = '+380501234567';

  it('starts with the push for Russian mobiles only', () => {
    expect(firstChannel(RU)).toBe('push');
    expect(firstChannel('+77012345678')).toBe('sms'); // Kazakhstan
    expect(firstChannel('+74951234567')).toBe('sms'); // landline
    expect(firstChannel(UA)).toBe('sms');
  });

  it('push: pending until confirmed, then signs in once', async () => {
    expect(AUTH_MODE).toBe('stub');
    vi.useFakeTimers();
    try {
      const s = await requestCode(RU);
      expect(s).toMatchObject({ channel: 'push', codeLength: null, nextChannel: 'flash_call', nextIn: 0 });
      expect((await pollCode(s.requestId, RU)).status).toBe('pending');
      vi.advanceTimersByTime(STUB_CONFIRM_MS);
      const r = await pollCode(s.requestId, RU);
      expect(r.status).toBe('verified');
      if (r.status === 'verified') expect(trialDaysLeft(r.session.trialEndsAt)).toBe(7);
      expect((await pollCode(s.requestId, RU)).status).toBe('expired');
    } finally {
      vi.useRealTimers();
    }
  });

  it('«Окно не пришло» → call code; SMS only after the wait', async () => {
    vi.useFakeTimers();
    try {
      const { requestId } = await requestCode(RU);
      const call = await nextChannel(requestId, RU);
      expect(call.status === 'pending' && call.state).toMatchObject({ channel: 'flash_call', codeLength: 4, attemptsLeft: 3, nextChannel: 'sms', nextIn: STUB_SMS_AFTER_S });

      const early = await nextChannel(requestId, RU);
      expect(early.status === 'pending' && early.state.channel).toBe('flash_call');

      const wrong = await verifyCode(requestId, RU, '0000');
      expect(wrong.status === 'wrong' && wrong.state.attemptsLeft).toBe(2);

      vi.advanceTimersByTime(STUB_SMS_AFTER_S * 1000);
      const sms = await nextChannel(requestId, RU);
      expect(sms.status === 'pending' && sms.state).toMatchObject({ channel: 'sms', attemptsLeft: 3 });
      expect((await verifyCode(requestId, RU, STUB_CALL_CODE)).status).toBe('wrong');
      expect((await verifyCode(requestId, RU, STUB_SMS_CODE)).status).toBe('verified');
    } finally {
      vi.useRealTimers();
    }
  });

  it('call code signs in; three wrong tries open the next channel at once', async () => {
    const a = await requestCode(RU);
    await nextChannel(a.requestId, RU);
    expect((await verifyCode(a.requestId, RU, STUB_CALL_CODE)).status).toBe('verified');

    const b = await requestCode(RU);
    await nextChannel(b.requestId, RU);
    await verifyCode(b.requestId, RU, '1');
    await verifyCode(b.requestId, RU, '2');
    const last = await verifyCode(b.requestId, RU, '3');
    expect(last.status === 'wrong' && last.state).toMatchObject({ attemptsLeft: 0, nextIn: 0 });
    expect((await verifyCode(b.requestId, RU, STUB_CALL_CODE)).status).toBe('wrong');
  });

  it('a foreign number goes straight to the SMS code', async () => {
    const s = await requestCode(UA);
    expect(s).toMatchObject({ channel: 'sms', codeLength: 4, nextChannel: 'sms' });
    expect(s.nextIn).toBeGreaterThan(0);
    expect((await verifyCode(s.requestId, UA, STUB_SMS_CODE)).status).toBe('verified');
  });
});

describe('server answers', () => {
  it('maps the state', () => {
    expect(toStatus({ status: 'wrong', request_id: 'r', channel: 'flash_call', code_length: 4, attempts_left: 1, next_channel: 'sms', next_in: 12 }, '+79123456789'))
      .toEqual({ status: 'wrong', state: { requestId: 'r', channel: 'flash_call', codeLength: 4, attemptsLeft: 1, nextChannel: 'sms', nextIn: 12 } });
    expect(toStatus({ status: 'expired' }, '+79123456789')).toEqual({ status: 'expired' });
  });

  it('a sign-in carries the account and the whole access', () => {
    const r = toStatus({
      status: 'verified', token: 'tk', trial_ends_at: '2026-12-21T00:00:00Z', account: { id: 'acc' },
      access: { trial_ends_at: '2026-12-21T00:00:00Z', paid_until: '2027-01-01T00:00:00Z', state: 'paid', plan: 'month' },
    }, '+79123456789');
    expect(r.status).toBe('verified');
    if (r.status === 'verified') expect(r.session).toMatchObject({ phone: '+79123456789', token: 'tk', accountId: 'acc', paidUntil: '2027-01-01T00:00:00Z', plan: 'month' });
  });
});
