import React from 'react';
import { IonIcon } from '@ionic/react';
import { closeOutline, giftOutline } from 'ionicons/icons';
import { useAuth } from './AuthProvider';
import { trialDaysLeft } from '../lib/auth';
import { useT } from '../lib/i18n';
import './TrialBanner.css';

export const trialDate = (endsAt: string, lang: string) =>
  new Date(endsAt).toLocaleDateString(lang, { day: 'numeric', month: 'long' });

/** «Бесплатно до 28 ноября» on the project list while the trial runs; the cross hides it for good */
const TrialBanner: React.FC<{ className?: string }> = ({ className }) => {
  const { t, lang } = useT();
  const { session, update } = useAuth();
  if (!session || session.bannerHidden || trialDaysLeft(session.trialEndsAt) === 0) return null;
  return (
    <div className={`trial-banner card ${className ?? ''}`}>
      <div className="trial-banner__icon"><IonIcon icon={giftOutline} /></div>
      <div className="trial-banner__text">
        <b>{t('auth.bannerTitle', { date: trialDate(session.trialEndsAt, lang) })}</b>
        <span>{t('auth.bannerSub')}</span>
      </div>
      <button className="trial-banner__close" onClick={() => update({ bannerHidden: true })} aria-label={t('auth.hide')}>
        <IonIcon icon={closeOutline} />
      </button>
    </div>
  );
};

export default TrialBanner;
