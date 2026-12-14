import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fmtMoney } from '../lib/format';
import { IonIcon, IonSpinner } from '@ionic/react';
import {
  addOutline, checkmarkCircle, cloudDoneOutline, createOutline, folderOpenOutline,
  lockClosedOutline, refreshOutline, sparklesOutline,
} from 'ionicons/icons';
import { accessPatch } from '../lib/auth';
import {
  PaidAction, Plan, POLL_MS, checkPayment, defaultPlan, fetchPlans, isLocked, noSubscription, openPaymentPage, perMonth, savingPct, startPayment,
} from '../lib/billing';

import { useT } from '../lib/i18n';
import { useAuth } from './AuthProvider';
import ActionButton from './ActionButton';
import BottomSheet from './BottomSheet';
import './BillingProvider.css';

interface BillingCtx {
  /** trial over and nothing paid */
  locked: boolean;
  /** opens the plans; onContinue runs from «Готово» once paid */
  open: (reason?: PaidAction, onContinue?: () => void) => void;
  /** true = go ahead; false = locked, the plans are open instead */
  requirePaid: (reason: PaidAction, onContinue?: () => void) => boolean;
}

const Ctx = createContext<BillingCtx>({ locked: false, open: () => {}, requirePaid: () => true });
export const useBilling = () => useContext(Ctx);

export const fullDate = (iso: string, lang: string) =>
  new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });

type Step = 'plans' | 'waiting' | 'done';
/** The subscription is sold in roubles, whatever the master prices ceilings in */
const rub = (v: number) => fmtMoney(v, 'RUB');

const GIVE_UP_MS = 10 * 60_000;

const BillingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, lang } = useT();
  const { session, update } = useAuth();
  const locked = isLocked(session);
  const hidden = noSubscription(session);

  const [isOpen, setOpen] = useState(false);
  const [reason, setReason] = useState<PaidAction | undefined>();
  const onContinue = useRef<(() => void) | undefined>(undefined);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState('');
  const [step, setStep] = useState<Step>('plans');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const payment = useRef<{ id: string; since: number } | null>(null);
  /** the bank has been quiet too long: no more polling, «Проверить ещё раз» still asks */
  const [slow, setSlow] = useState(false);

  const open = useCallback((why?: PaidAction, then?: () => void) => {
    if (hidden) { then?.(); return; } // nothing to subscribe to
    setReason(why);
    onContinue.current = then;
    setStep('plans');
    setError('');
    setSlow(false);
    setOpen(true);
  }, [hidden]);

  const requirePaid = useCallback((why: PaidAction, then?: () => void) => {
    if (!locked) return true;
    open(why, then);
    return false;
  }, [locked, open]);

  // plans are data on the server: load when the sheet opens
  useEffect(() => {
    if (!isOpen || !session || plans.length) return;
    fetchPlans(session.token)
      .then(p => { setPlans(p); setSelected(defaultPlan(p)?.code ?? ''); })
      .catch(() => setError(t('pay.error')));
  }, [isOpen, session, plans.length, t]);

  const check = useCallback(async () => {
    const p = payment.current;
    if (!p || !session) return;
    try {
      const r = await checkPayment(session.token, p.id, session);
      if (r.status === 'succeeded') {
        payment.current = null;
        if (r.access) update(accessPatch(r.access));
        setStep('done');
      } else if (r.status === 'canceled') {
        payment.current = null;
        setError(t('pay.canceled'));
        setStep('plans');
      } else if (r.status === 'mismatch') {
        payment.current = null;
        setError(t('pay.mismatch'));
        setStep('plans');
      } else if (Date.now() - p.since > GIVE_UP_MS) {
        // the payment is kept: a late confirmation is still picked up by hand, no paying twice
        setSlow(true);
      }
    } catch { /* offline: next tick or «Проверить ещё раз» */ }
  }, [session, update, t]);

  // waiting for the bank: poll, and check at once when the master comes back to the app
  useEffect(() => {
    if (step !== 'waiting') return;
    const every = slow ? undefined : setInterval(() => { void check(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', onVisible); };
  }, [step, check, slow]);

  const pay = async () => {
    if (!session || !selected || busy) return;
    setBusy(true);
    setError('');
    try {
      const p = await startPayment(session.token, selected);
      payment.current = { id: p.id, since: Date.now() };
      setSlow(false);
      if (p.confirmationUrl) openPaymentPage(p.confirmationUrl);
      setStep('waiting');
      if (!p.confirmationUrl) await check();
    } catch {
      setError(t('pay.error'));
    } finally {
      setBusy(false);
    }
  };

  const close = () => setOpen(false);
  const finish = () => {
    const then = onContinue.current;
    close();
    then?.();
  };

  const plan = plans.find(p => p.code === selected);

  return (
    <Ctx.Provider value={{ locked, open, requirePaid }}>
      {children}
      <BottomSheet isOpen={isOpen} onClose={close} className="pay-sheet">
        <div className="sheet__content pay-sheet__content">
          {step === 'plans' && (
            <>
              {reason && (
                <div className="pay-sheet__why"><IonIcon icon={lockClosedOutline} />{t(`pay.why.${reason}`)}</div>
              )}
              <div className="pay-sheet__title">{t('pay.title')}</div>
              <div className="pay-sheet__plans" role="radiogroup">
                {plans.map(p => {
                  const saving = savingPct(p, plans);
                  return (
                    <button key={p.code} role="radio" aria-checked={selected === p.code}
                      className={`pay-plan${selected === p.code ? ' on' : ''}`} onClick={() => setSelected(p.code)}>
                      {saving > 0 && <span className="pay-plan__badge">−{saving}%</span>}
                      <span className="pay-plan__dot" />
                      <span className="pay-plan__name">{t(`pay.plan.${p.code}`)}</span>
                      <span className="pay-plan__price">{rub(p.price)}</span>
                      <span className="pay-plan__per">{p.months > 1 ? t('pay.perMonth', { price: rub(perMonth(p)) }) : t('pay.monthly')}</span>
                    </button>
                  );
                })}
              </div>
              <div className="pay-sheet__inc">
                <div><IonIcon icon={folderOpenOutline} />{t('pay.incProjects')}</div>
                <div><IonIcon icon={createOutline} />{t('pay.incEdit')}</div>
                <div><IonIcon icon={sparklesOutline} />{t('pay.incAi')}</div>
                <div><IonIcon icon={cloudDoneOutline} />{t('pay.incCloud')}</div>
              </div>
              {error && <div className="pay-sheet__error">{error}</div>}
              <ActionButton solid disabled={!plan || busy} onClick={pay}>
                {plan ? t('pay.pay', { price: rub(plan.price) }) : '…'}
              </ActionButton>
              <div className="pay-sheet__fine">{t('pay.fine')}<br />{t('pay.fineRenew')}</div>
            </>
          )}

          {step === 'waiting' && (
            <div className="pay-sheet__center">
              <IonSpinner name="crescent" className="pay-sheet__spin" />
              <div className="pay-sheet__title">{t('pay.waitTitle')}</div>
              <div className="pay-sheet__sub">{t(slow ? 'pay.waitSlow' : 'pay.waitSub')}</div>
              <ActionButton icon={refreshOutline} onClick={() => { void check(); }}>{t('pay.checkAgain')}</ActionButton>
              <button className="pay-sheet__text-btn" onClick={close}>{t('pay.close')}</button>
            </div>
          )}

          {step === 'done' && session?.paidUntil && (
            <>
              <div className="pay-sheet__hero"><IonIcon icon={checkmarkCircle} /></div>
              <div className="pay-sheet__title">{t('pay.doneTitle')}</div>
              <div className="pay-sheet__sub">
                {t('pay.doneUntil', { date: fullDate(session.paidUntil, lang) })}{session.autoRenew ? t('pay.renews') : ''}
              </div>
              <div className="pay-sheet__chk">
                <div><IonIcon icon={checkmarkCircle} />{t('pay.incProjects')}</div>
                <div><IonIcon icon={checkmarkCircle} />{t('pay.incEdit')}</div>
                <div><IonIcon icon={checkmarkCircle} />{t('pay.incAi')}</div>
              </div>
              <ActionButton solid icon={reason === 'newProject' ? addOutline : undefined} onClick={finish}>
                {reason === 'newProject' ? t('pay.createProject') : t('pay.continue')}
              </ActionButton>
            </>
          )}
        </div>
      </BottomSheet>
    </Ctx.Provider>
  );
};

export default BillingProvider;
