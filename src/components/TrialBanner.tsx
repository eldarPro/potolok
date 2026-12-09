import React from 'react';
import { IonIcon } from '@ionic/react';
import { closeOutline, giftOutline, hourglassOutline } from 'ionicons/icons';
import { useAuth } from './AuthProvider';
import { trialDaysLeft } from '../lib/auth';
import { isPaid, noSubscription } from '../lib/billing';
import { useBilling } from './BillingProvider';
import { useT } from '../lib/i18n';
import './TrialBanner.css';

export const trialDate = (endsAt: string, lang: string) =>
  new Date(endsAt).toLocaleDateString(lang, { day: 'numeric', month: 'long' });

/** Whether the project list has a trial line to show (decides the hero around it). */
export const useTrialBannerVisible = () => {
  const { session } = useAuth();
  const { locked } = useBilling();
  if (!session || noSubscription(session)) return false;
  if (locked) return true;
  return !(session.bannerHidden || isPaid(session) || trialDaysLeft(session.trialEndsAt) === 0);
};

/**
 * One line in the blue hero of the project list, not a card: «Бесплатно до 28 ноября ·
 * всё открыто» while the trial runs (the cross hides it for good); once it's over and
 * nothing is paid, amber «7 дней прошли · Оформить», not hideable.
 */
const TrialBanner: React.FC = () => {
  const { t, lang } = useT();
  const { session, update } = useAuth();
  const { locked, open } = useBilling();
  const visible = useTrialBannerVisible();
  if (!session || !visible) return null;
  if (locked) {
    return (
      <div className="trial-banner trial-banner--over">
        <IonIcon className="trial-banner__icon" icon={hourglassOutline} />
        <span className="trial-banner__text"><b>{t('pay.bannerTitle')}</b></span>
        <button className="trial-banner__go" onClick={() => open()}>{t('pay.subscribe')}</button>
      </div>
    );
  }
  return (
    <div className="trial-banner">
      <IonIcon className="trial-banner__icon" icon={giftOutline} />
      <span className="trial-banner__text">
        <b>{t('auth.bannerTitle', { date: trialDate(session.trialEndsAt, lang) })}</b>
        {' · '}{t('auth.bannerSub')}
      </span>
      <button className="trial-banner__close" onClick={() => update({ bannerHidden: true })} aria-label={t('auth.hide')}>
        <IonIcon icon={closeOutline} />
      </button>
    </div>
  );
};

export default TrialBanner;
