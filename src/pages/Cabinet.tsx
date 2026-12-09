import AdaptivePage from '../components/AdaptivePage';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonList, IonItem, IonLabel, IonIcon,
  useIonViewWillEnter, useIonToast,
} from '@ionic/react';
import {
  personOutline, barChartOutline, bookOutline, languageOutline, logOutOutline, cardOutline,
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { MasterProfile } from '../types';
import { loadMasterProfile } from '../lib/storage';
import { useT, LANGS } from '../lib/i18n';
import { useConfirm, useMenu } from '../components/Dialogs';
import { useAuth } from '../components/AuthProvider';
import { accessPatch } from '../lib/auth';
import { isPaid, noSubscription, setAutoRenew } from '../lib/billing';
import { useBilling } from '../components/BillingProvider';
import { formatE164 } from '../lib/phone';
import './Cabinet.css';

/** The handbook isn't ready for masters yet; the page and its route stay, only the menu item is hidden */
const SHOW_HANDBOOK = false;

const Cabinet: React.FC = () => {
  const history = useHistory();
  const { t, lang, setLang } = useT();
  const [profile, setProfile] = useState<MasterProfile>(loadMasterProfile());
  const menu = useMenu();
  const confirm = useConfirm();
  const { session, signOut, update } = useAuth();
  const billing = useBilling();
  const locked = billing.locked;
  const paid = isPaid(session);
  const subscriptionMenu = () => {
    if (!session) return;
    menu({
      title: t('cab.subscription'),
      // the date and renewal moved here from the row, which keeps one short line
      subtitle: t(session.autoRenew ? 'cab.subUntilRenew' : 'cab.subUntil', { date: new Date(session.paidUntil!).toLocaleDateString(lang) }),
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
            {profile.logo ? (
              <img className="cabinet-avatar cabinet-avatar--logo" src={profile.logo} alt="" />
            ) : (
              <div className={`cabinet-avatar${isEmpty ? ' cabinet-avatar--empty' : ''}`}>
                {initial || <IonIcon icon={personOutline} style={{ fontSize: 26 }} />}
              </div>
            )}
            <div className="cabinet-profile-info">
              <h2>{profile.name.trim() || t('cab.master')}</h2>
              {profile.company && <p>{profile.company}</p>}
              {!profile.company && !session && profile.phone && <p>{profile.phone}</p>}
              {/* the account the master signed in with */}
              {session && <p>{formatE164(session.phone)}</p>}
            </div>
          </div>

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
            {SHOW_HANDBOOK && (
              <IonItem button detail onClick={() => history.push('/tabs/cabinet/handbook')} lines="full">
                <IonIcon icon={bookOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.handbook')}</IonLabel>
              </IonItem>
            )}
            <IonItem button detail onClick={openLangPicker} lines={session && session.billingEnabled !== false ? 'full' : 'none'}>
              <IonIcon icon={languageOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('lang.changeItem')}</IonLabel>
            </IonItem>
            {/* unlimited plan: the state only, nothing to buy or renew */}
            {session?.unlimited && session.billingEnabled !== false && (
              <IonItem lines="none">
                <IonIcon icon={cardOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.subscription')}</IonLabel>
                <span slot="end" className="cabinet-sub-state cabinet-sub-state--paid">{t('cab.subUnlimited')}</span>
              </IonItem>
            )}
            {session && !noSubscription(session) && <>
              {/* one line like the other rows: the state on the right, the whole row opens it */}
              <IonItem button detail onClick={paid ? subscriptionMenu : () => billing.open()} lines="none">
                <IonIcon icon={cardOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.subscription')}</IonLabel>
                <span slot="end" className={`cabinet-sub-state cabinet-sub-state--${paid ? 'paid' : locked ? 'none' : 'trial'}`}>
                  {paid
                    ? t('cab.subPaidShort', { plan: capitalize(t(`pay.planName.${session.plan ?? 'month'}`)), date: shortDate(session.paidUntil!, lang) })
                    : locked ? t('cab.subNone') : t('cab.subTrial', { date: shortDate(session.trialEndsAt, lang) })}
                </span>
              </IonItem>
            </>}
          </IonList>

          {/* apart from the rest, so it isn't tapped by accident */}
          {session && (
            <IonList className="cabinet-menu cabinet-account">
              <IonItem button detail={false} onClick={signOutAsk} lines="none" className="cabinet-logout">
                <IonIcon icon={logOutOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.logout')}</IonLabel>
              </IonItem>
            </IonList>
          )}
        </div>
      </IonContent>
    </AdaptivePage>
  );
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «12 дек.» — short enough for the right side of a menu row */
const shortDate = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short' });

export default Cabinet;
