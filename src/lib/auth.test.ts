import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_MODE, STUB_CALL_CODE, STUB_CONFIRM_MS, STUB_MAX_CALLS, STUB_MAX_MESSAGES, STUB_RESEND_S, STUB_SMS_CODE,
  pollCode, requestCode, sendCode, stubStart, toStatus, trialDaysLeft, trialEnd, verifyCode,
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

describe('sign-in stub walks every path', () => {
  const RU = '+79123456789';
  const CANCELS = '+79123456780'; // the stub's window fails on numbers ending in 0
  const UA = '+380501234567';
  const ALL = ['telegram', 'whatsapp', 'flash_call'];

  it('the window for +79… only, the choice elsewhere', () => {
    expect(stubStart(RU)).toBe('push');
    expect(stubStart('+77012345678')).toBe('choose'); // Kazakhstan
    expect(stubStart('+74951234567')).toBe('choose'); // landline
    expect(stubStart(UA)).toBe('choose');
  });

  it('window: pending until confirmed, then signs in once', async () => {
    expect(AUTH_MODE).toBe('stub');
    vi.useFakeTimers();
    try {
      const s = await requestCode(RU);
      expect(s).toMatchObject({ channel: 'push', codeLength: null, reason: null, channels: ALL });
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

  it('a cancelled window turns into the choice with the reason', async () => {
    vi.useFakeTimers();
    try {
      const s = await requestCode(CANCELS);
      vi.advanceTimersByTime(STUB_CONFIRM_MS);
      const r = await pollCode(s.requestId, CANCELS);
      expect(r.status === 'pending' && r.state).toMatchObject({ channel: 'choose', reason: 'push_failed', channels: ALL });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a foreign number: the choice without a reason, each channel signs in with its code', async () => {
    const s = await requestCode(UA);
    expect(s).toMatchObject({ channel: 'choose', reason: null, codeLength: null, channels: ALL });
    for (const [ch, code] of [['telegram', STUB_SMS_CODE], ['whatsapp', STUB_SMS_CODE], ['flash_call', STUB_CALL_CODE]] as const) {
      const { requestId } = await requestCode(UA);
      const r = await sendCode(requestId, UA, ch);
      expect(r.status === 'pending' && r.state).toMatchObject({ channel: ch, codeLength: 4, attemptsLeft: 3, resendIn: STUB_RESEND_S });
      expect((await verifyCode(requestId, UA, code === STUB_SMS_CODE ? STUB_CALL_CODE : STUB_SMS_CODE)).status).toBe('wrong');
      expect((await verifyCode(requestId, UA, code)).status).toBe('verified');
    }
  });

  it('a channel may be picked while the window is up', async () => {
    const { requestId } = await requestCode(RU);
    const r = await sendCode(requestId, RU, 'telegram');
    expect(r.status === 'pending' && r.state.channel).toBe('telegram');
    expect((await verifyCode(requestId, RU, STUB_SMS_CODE)).status).toBe('verified');
  });

  it('wrong codes: tries left, then «ещё раз» at once', async () => {
    const { requestId } = await requestCode(UA);
    await sendCode(requestId, UA, 'whatsapp');
    const w = await verifyCode(requestId, UA, '0000');
    expect(w.status === 'wrong' && w.state).toMatchObject({ attemptsLeft: 2 });
    await verifyCode(requestId, UA, '1111');
    const last = await verifyCode(requestId, UA, '2222');
    expect(last.status === 'wrong' && last.state).toMatchObject({ attemptsLeft: 0, resendIn: 0 });
    expect((await verifyCode(requestId, UA, STUB_SMS_CODE)).status).toBe('wrong');
    const again = await sendCode(requestId, UA, 'whatsapp');
    expect(again.status === 'pending' && !again.error && again.state.attemptsLeft).toBe(3);
  });

  it('the same channel after the wait, another at once; then the limit', async () => {
    vi.useFakeTimers();
    try {
      const { requestId } = await requestCode(UA);
      await sendCode(requestId, UA, 'telegram');
      const early = await sendCode(requestId, UA, 'telegram');
      expect(early.status === 'pending' && early.error).toBe('too_early');
      const wa = await sendCode(requestId, UA, 'whatsapp');
      expect(wa.status === 'pending' && !wa.error && wa.state.channel).toBe('whatsapp');
      vi.advanceTimersByTime(STUB_RESEND_S * 1000);
      for (let i = 2; i < STUB_MAX_MESSAGES; i++) await sendCode(requestId, UA, 'whatsapp');
      const lim = await sendCode(requestId, UA, 'telegram');
      expect(lim.status === 'pending' && lim.error).toBe('limit');
      if (lim.status === 'pending') expect(lim.state.channels).toEqual(['flash_call']);

      for (let i = 0; i < STUB_MAX_CALLS; i++) {
        vi.advanceTimersByTime(STUB_RESEND_S * 1000);
        await sendCode(requestId, UA, 'flash_call');
      }
      const r = await pollCode(requestId, UA);
      expect(r.status === 'pending' && r.state).toMatchObject({ channels: [], channel: 'flash_call' });
      if (r.status === 'pending') expect(r.state.retryIn).toBeGreaterThan(0);
      expect((await verifyCode(requestId, UA, STUB_CALL_CODE)).status).toBe('verified');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('server answers', () => {
  it('maps the state', () => {
    expect(toStatus({
      status: 'wrong', request_id: 'r', channel: 'flash_call', reason: null, channels: ['telegram', 'whatsapp'],
      code_length: 4, attempts_left: 1, resend_in: 12, call_in: 30, retry_in: null,
    }, '+79123456789')).toEqual({
      status: 'wrong',
      state: {
        requestId: 'r', channel: 'flash_call', reason: null, channels: ['telegram', 'whatsapp'],
        codeLength: 4, attemptsLeft: 1, resendIn: 12, callIn: 30, retryIn: null,
      },
    });
    const lim = toStatus({ status: 'pending', request_id: 'r', channel: 'choose', reason: 'push_failed', channels: [], retry_in: 900, error: 'limit' }, '+7');
    expect(lim).toMatchObject({ status: 'pending', error: 'limit', state: { channel: 'choose', reason: 'push_failed', channels: [], retryIn: 900, resendIn: 0 } });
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
