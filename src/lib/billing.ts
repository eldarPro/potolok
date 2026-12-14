// Subscription after the trial. Prices and plans come from the server (they are
// data in its config); the phone decides what is locked and shows the plans.
// The master pays on ЮKassa's page in the browser; the phone polls the payment.

import { AUTH_MODE, AuthSession, ServerAccess, toAccess, Access, trialDaysLeft } from './auth';
import { api } from './api';
import type { Room } from '../types';

export interface Plan {
  code: string;
  /** rubles for the whole period */
  price: number;
  months: number;
}

/**
 * What needs a subscription once the trial is over. Old projects stay open and
 * their estimate and workshop PDFs still go out, but nothing new is made in them:
 * no new rooms, no redrawn outline, no other client — or one paid-for project
 * would be reused for every next order.
 */
export type PaidAction = 'newProject' | 'newRoom' | 'editDrawing' | 'editClient' | 'ai';

/** The edit moves the room's outline (drawn, dragged, measured, wiped) */
export function changesDrawing(room: Room, partial: Partial<Room>): boolean {
  const pts = partial.points;
  if (!pts) return false;
  return pts.length !== room.points.length || pts.some((p, i) => p.x !== room.points[i].x || p.y !== room.points[i].y);
}

export const POLL_MS = 3000;

/**
 * No subscription to speak of: turned off for everyone in /admin, or this account has
 * the unlimited plan. Then the app shows no trial, no plans and locks nothing.
 */
export const noSubscription = (session: AuthSession | null) =>
  !!session && (session.billingEnabled === false || !!session.unlimited);

/** Locked = signed in, trial over and nothing paid. No sign-in (a build without a server) locks nothing. */
export function isLocked(session: AuthSession | null, now = new Date()): boolean {
  if (!session || AUTH_MODE === 'off' || noSubscription(session)) return false;
  if (session.paidUntil && new Date(session.paidUntil) > now) return false;
  return trialDaysLeft(session.trialEndsAt, now) === 0;
}

export const isPaid = (session: AuthSession | null, now = new Date()) =>
  !!session?.paidUntil && new Date(session.paidUntil) > now;

export const perMonth = (p: Plan) => Math.round(p.price / Math.max(1, p.months));

/** Saving of a plan against paying monthly, in whole percent (0 for the monthly plan). */
export function savingPct(p: Plan, plans: Plan[]): number {
  const monthly = plans.find(x => x.months === 1);
  if (!monthly || p.months <= 1) return 0;
  // rounded down: never promise more than the real saving
  return Math.floor((1 - p.price / (monthly.price * p.months)) * 100);
}

/** The longest plan is offered first: it is the better deal. */
export const defaultPlan = (plans: Plan[]) => [...plans].sort((a, b) => b.months - a.months)[0];

// ── server ──

// a build without a server (dev stub): the same flow, paid at once
const STUB_PLANS: Plan[] = [{ code: 'month', price: 990, months: 1 }, { code: 'year', price: 7900, months: 12 }];

// Whether subscriptions are on, before sign-in (the welcome screen speaks of the trial
// only then). The last answer is kept for offline starts; unknown = say nothing.
const BILLING_KEY = 'billing_enabled';

export function cachedBillingEnabled(): boolean | null {
  if (AUTH_MODE !== 'server') return true;
  const v = localStorage.getItem(BILLING_KEY);
  return v === null ? null : v === '1';
}

export async function fetchBillingEnabled(): Promise<boolean | null> {
  if (AUTH_MODE !== 'server') return true;
  try {
    const r = await api<{ billing_enabled: boolean }>('/billing/config');
    localStorage.setItem(BILLING_KEY, r.billing_enabled ? '1' : '0');
    return r.billing_enabled;
  } catch {
    return cachedBillingEnabled();
  }
}

export async function fetchPlans(token: string): Promise<Plan[]> {
  if (AUTH_MODE !== 'server') return STUB_PLANS;
  return (await api<{ plans: Plan[] }>('/billing/plans', { token })).plans;
}

export interface PaymentStart {
  id: string;
  /** ЮKassa's page; null when there's nothing to open (stub) */
  confirmationUrl: string | null;
}

export async function startPayment(token: string, plan: string): Promise<PaymentStart> {
  if (AUTH_MODE !== 'server') return { id: `stub-${plan}`, confirmationUrl: null };
  const r = await api<{ id: string; confirmation_url: string | null }>('/billing/payments', { method: 'POST', body: { plan }, token });
  return { id: r.id, confirmationUrl: r.confirmation_url };
}

export interface PaymentState {
  /** mismatch = the bank took another amount than the plan's: support sorts it out, nothing is extended */
  status: 'pending' | 'succeeded' | 'canceled' | 'mismatch';
  access: Access | null;
}

export async function checkPayment(token: string, id: string, session?: AuthSession): Promise<PaymentState> {
  if (AUTH_MODE !== 'server') {
    const plan = STUB_PLANS.find(p => `stub-${p.code}` === id) ?? STUB_PLANS[0];
    const from = session?.paidUntil && new Date(session.paidUntil) > new Date() ? new Date(session.paidUntil) : new Date();
    from.setMonth(from.getMonth() + plan.months);
    return {
      status: 'succeeded',
      access: { trialEndsAt: session?.trialEndsAt ?? new Date().toISOString(), paidUntil: from.toISOString(), state: 'paid',
        plan: plan.code, autoRenew: true, paymentMethod: 'Карта *4242', unlimited: false, billingEnabled: true },
    };
  }
  const r = await api<{ status: PaymentState['status']; access: ServerAccess }>(`/billing/payments/${encodeURIComponent(id)}`, { token });
  return { status: r.status, access: toAccess(r.access) };
}

export async function setAutoRenew(token: string, on: boolean): Promise<Access | null> {
  if (AUTH_MODE !== 'server') return null;
  const r = await api<{ access: ServerAccess }>('/billing/subscription', { method: 'PATCH', body: { auto_renew: on }, token });
  return toAccess(r.access);
}

/** The bank page goes to the system browser: the app stays where it was. */
export function openPaymentPage(url: string): void {
  window.open(url, '_blank', 'noopener');
}
