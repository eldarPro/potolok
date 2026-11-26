import AdaptivePage from '../components/AdaptivePage';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonList, IonItem, IonLabel, IonIcon,
  useIonViewWillEnter, useIonToast,
} from '@ionic/react';
import {
  personOutline, barChartOutline, bookOutline, languageOutline, phonePortraitOutline, logOutOutline, trashOutline, cardOutline,
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { MasterProfile } from '../types';
import { loadMasterProfile } from '../lib/storage';
import { useT, LANGS } from '../lib/i18n';
import { useConfirm, useMenu } from '../components/Dialogs';
import { useAuth } from '../components/AuthProvider';
import { trialDate } from '../components/TrialBanner';
import { AUTH_MODE, accessPatch, deleteAccount } from '../lib/auth';
import { isPaid, setAutoRenew } from '../lib/billing';
import { useBilling } from '../components/BillingProvider';
import { formatE164 } from '../lib/phone';
import { SyncStatus, useSync } from '../components/SyncProvider';
import './Cabinet.css';

const Cabinet: React.FC = () => {
  const history = useHistory();
  const { t, lang, setLang } = useT();
  const [profile, setProfile] = useState<MasterProfile>(loadMasterProfile());
  const menu = useMenu();
  const confirm = useConfirm();
  const { session, signOut, update } = useAuth();
  const sync = useSync();
  const billing = useBilling();
  const locked = billing.locked;
  const paid = isPaid(session);
  const subscriptionMenu = () => {
    if (!session) return;
    menu({
      title: t('cab.subscription'),
      items: [{
        label: t(session.autoRenew ? 'cab.renewOff' : 'cab.renewOn'),
        onClick: async () => {
          try {
            const a = await setAutoRenew(session.token, !session.autoRenew);
            if (a) update(accessPatch(a));
          } catch {
            presentToast({ message: t('pay.error'), duration: 2500, color: 'danger', position: 'top' });
          }
        },
      }],
    });
  };
  const signOutAsk = async () => {
    const ok = await confirm({ title: t('cab.logoutTitle'), message: t('cab.logoutMsg'), confirmText: t('cab.logout'), tone: 'warning', icon: logOutOutline });
    if (ok) signOut();
  };
  const [presentToast] = useIonToast();
  const deleteAccountAsk = async () => {
    if (!session) return;
    const ok = await confirm({ title: t('cab.deleteAccountTitle'), message: t('cab.deleteAccountMsg'), confirmText: t('cab.deleteAccount'), tone: 'danger', icon: trashOutline });
    if (!ok) return;
    try {
      await deleteAccount(session.token);
      signOut({ remote: false });
    } catch {
      presentToast({ message: t('cab.deleteAccountFailed'), duration: 3000, color: 'danger', position: 'top' });
    }
  };
  const openLangPicker = () => menu({
    title: t('cab.language'),
    items: LANGS.map(l => ({ label: `${l.flag}  ${l.name}`, selected: lang === l.code, onClick: () => setLang(l.code) })),
  });

  useEffect(() => {
    setProfile(loadMasterProfile());
  }, []);

  useIonViewWillEnter(() => {
    setProfile(loadMasterProfile());
  });

  const isEmpty = !profile.name.trim();
  const initial = profile.name.trim()[0]?.toUpperCase() ?? '';

  return (
    <AdaptivePage inTabs layout="overview" className="cabinet-page">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonTitle>{t('cab.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="cabinet-content">
        <div className="blue-hero cabinet-hero">
          <div className="cabinet-profile-header">
            <div className={`cabinet-avatar${isEmpty ? ' cabinet-avatar--empty' : ''}`}>
              {initial || <IonIcon icon={personOutline} style={{ fontSize: 26 }} />}
            </div>
            <div className="cabinet-profile-info">
              <h2>{profile.name.trim() || t('cab.master')}</h2>
              {profile.company && <p>{profile.company}</p>}
              {!profile.company && profile.phone && <p>{profile.phone}</p>}
            </div>
          </div>

          {isEmpty && <p className="cabinet-fill-hint">{t('cab.fillData')}</p>}
        </div>

        <div className="cabinet-profile blue-hero-overlap">
          <IonList className="cabinet-menu">
            <IonItem button detail onClick={() => history.push('/tabs/cabinet/profile')} lines="full">
              <IonIcon icon={personOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('cab.profile')}</IonLabel>
            </IonItem>
            <IonItem button detail onClick={() => history.push('/tabs/cabinet/stats')} lines="full">
              <IonIcon icon={barChartOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('cab.stats')}</IonLabel>
            </IonItem>
            <IonItem button detail onClick={() => history.push('/tabs/cabinet/handbook')} lines="full">
              <IonIcon icon={bookOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('cab.handbook')}</IonLabel>
            </IonItem>
            <IonItem button detail onClick={openLangPicker} lines="none">
              <IonIcon icon={languageOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('lang.changeItem')}</IonLabel>
            </IonItem>
          </IonList>

          {session && (
            <IonList className="cabinet-menu cabinet-account">
              <IonItem lines="full">
                <IonIcon icon={phonePortraitOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>
                  {formatE164(session.phone)}
                  {sync.status !== 'off' && (
                    <p className={`cabinet-sync cabinet-sync--${sync.status}`} onClick={sync.syncNow}>
                      {syncText(sync.status, sync.pending, sync.lastSyncAt, t, lang)}
                    </p>
                  )}
                </IonLabel>
              </IonItem>
              {paid ? (
                <IonItem button detail onClick={subscriptionMenu} lines="full">
                  <IonIcon icon={cardOutline} slot="start" className="cabinet-menu-icon" />
                  <IonLabel>
                    {t('cab.subPaid', { plan: t(`pay.planName.${session.plan ?? 'month'}`) })}
                    <p className="cabinet-trial">
                      {t(session.autoRenew ? 'cab.subUntilRenew' : 'cab.subUntil', { date: new Date(session.paidUntil!).toLocaleDateString(lang) })}
                    </p>
                  </IonLabel>
                </IonItem>
              ) : (
                <IonItem lines="full">
                  <IonIcon icon={cardOutline} slot="start" className="cabinet-menu-icon" />
                  <IonLabel>
                    {t('cab.subscription')}
                    <p className={locked ? 'cabinet-trial cabinet-trial--over' : 'cabinet-trial'}>
                      {locked ? t('cab.subNone') : t('cab.subTrial', { date: trialDate(session.trialEndsAt, lang) })}
                    </p>
                  </IonLabel>
                  <button slot="end" className={`cabinet-subscribe${locked ? '' : ' cabinet-subscribe--light'}`} onClick={() => billing.open()}>
                    {t('pay.subscribe')}
                  </button>
                </IonItem>
              )}
              <IonItem button detail={false} onClick={signOutAsk} lines={AUTH_MODE === 'server' ? 'full' : 'none'} className="cabinet-logout">
                <IonIcon icon={logOutOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.logout')}</IonLabel>
              </IonItem>
              {AUTH_MODE === 'server' && (
                <IonItem button detail={false} onClick={deleteAccountAsk} lines="none" className="cabinet-delete">
                  <IonIcon icon={trashOutline} slot="start" className="cabinet-menu-icon" />
                  <IonLabel>{t('cab.deleteAccount')}</IonLabel>
                </IonItem>
              )}
            </IonList>
          )}
        </div>
      </IonContent>
    </AdaptivePage>
  );
};

function syncText(status: SyncStatus, pending: number, lastSyncAt: string | undefined, t: (k: string, p?: Record<string, string | number>) => string, lang: string): string {
  if (status === 'syncing') return t('sync.syncing');
  if (status === 'upgrade') return t('sync.upgrade');
  if (status === 'offline') return pending ? t('sync.offlinePending', { n: pending }) : t('sync.offline');
  if (status === 'error') return t('sync.error');
  if (!lastSyncAt) return t('sync.never');
  const at = new Date(lastSyncAt);
  const time = Date.now() - at.getTime() < 60_000 ? t('sync.justNow')
    : at.toDateString() === new Date().toDateString()
      ? at.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
      : at.toLocaleDateString(lang, { day: 'numeric', month: 'short' });
  return t('sync.saved', { time });
}

export default Cabinet;
