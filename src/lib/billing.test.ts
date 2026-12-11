import { describe, expect, it } from 'vitest';
import { changesDrawing, defaultPlan, isLocked, isPaid, noSubscription, perMonth, savingPct, Plan } from './billing';
import { AuthSession } from './auth';
import type { Room } from '../types';

const plans: Plan[] = [{ code: 'month', price: 990, months: 1 }, { code: 'year', price: 7900, months: 12 }];
const now = new Date('2026-11-25T12:00:00Z');
const session = (over: Partial<AuthSession> = {}): AuthSession =>
  ({ phone: '+79123456789', token: 't', trialEndsAt: '2026-12-02T10:00:00Z', signedInAt: '', ...over });

describe('what is locked', () => {
  it('nothing during the trial', () => {
    expect(isLocked(session(), now)).toBe(false);
  });
  it('after the trial without payment', () => {
    expect(isLocked(session({ trialEndsAt: '2026-11-24T10:00:00Z' }), now)).toBe(true);
  });
  it('nothing while paid, again once the paid period ends', () => {
    const s = session({ trialEndsAt: '2026-11-01T10:00:00Z', paidUntil: '2026-12-25T10:00:00Z' });
    expect(isLocked(s, now)).toBe(false);
    expect(isPaid(s, now)).toBe(true);
    expect(isLocked(s, new Date('2026-12-26T00:00:00Z'))).toBe(true);
  });
  it('nothing while subscriptions are off, nor with the unlimited plan', () => {
    const over = { trialEndsAt: '2026-11-24T10:00:00Z' };
    expect(isLocked(session({ ...over, billingEnabled: false }), now)).toBe(false);
    expect(isLocked(session({ ...over, unlimited: true }), now)).toBe(false);
    expect(noSubscription(session({ unlimited: true }))).toBe(true);
    expect(noSubscription(session())).toBe(false);
  });
  it('nothing without sign-in', () => {
    expect(isLocked(null, now)).toBe(false);
  });
});

describe('plans', () => {
  it('a year costs 658 ₽ a month, 33% less than monthly', () => {
    expect(perMonth(plans[1])).toBe(658);
    expect(savingPct(plans[1], plans)).toBe(33);
    expect(savingPct(plans[0], plans)).toBe(0);
  });
  it('the year is offered first', () => {
    expect(defaultPlan(plans).code).toBe('year');
  });
});

describe('what counts as editing the drawing', () => {
  const room = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }] } as Room;
  it('a moved, added or wiped corner', () => {
    expect(changesDrawing(room, { points: [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 100, y: 80 }] })).toBe(true);
    expect(changesDrawing(room, { points: [...room.points, { x: 0, y: 80 }] })).toBe(true);
    expect(changesDrawing(room, { points: [] })).toBe(true);
  });
  it('not the same outline again, nor fabric, lights or a name', () => {
    expect(changesDrawing(room, { points: room.points.map(p => ({ ...p })) })).toBe(false);
    expect(changesDrawing(room, { name: 'Кухня', lighting: [] })).toBe(false);
  });
});
