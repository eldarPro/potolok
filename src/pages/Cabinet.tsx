import AdaptivePage from '../components/AdaptivePage';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonList, IonItem, IonLabel, IonIcon,
  useIonViewWillEnter, useIonToast,
} from '@ionic/react';
import {
  personOutline, barChartOutline, bookOutline, languageOutline, resizeOutline, logOutOutline, cardOutline, cloudOutline, trashOutline,
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { MasterProfile } from '../types';
import { loadMasterProfile, saveCurrency } from '../lib/storage';
import { useMasterCurrency } from '../lib/money';
import { currencySymbol } from '../lib/format';
import CurrencySheet from '../components/CurrencySheet';
import UnitsSheet from '../components/UnitsSheet';
import { useUnits } from '../lib/useUnits';
import { useT, LANGS } from '../lib/i18n';
import { useConfirm, useMenu } from '../components/Dialogs';
import { useAuth } from '../components/AuthProvider';
import { accessPatch, deleteAccount } from '../lib/auth';
import { useSync } from '../components/SyncProvider';
import { isPaid, noSubscription, setAutoRenew } from '../lib/billing';
import { useBilling } from '../components/BillingProvider';
import { formatE164 } from '../lib/phone';
import { siteHost, siteLinks } from '../lib/site';
import './Cabinet.css';

/** The handbook isn't ready for masters yet; the page and its route stay, only the menu item is hidden */
const SHOW_HANDBOOK = false;

const Cabinet: React.FC = () => {
  const history = useHistory();
  const { t, lang, setLang } = useT();
  const [profile, setProfile] = useState<MasterProfile>(loadMasterProfile());
  const menu = useMenu();
  const confirm = useConfirm();
  const currency = useMasterCurrency();
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const units = useUnits();
  const { session, signOut, update, forgetDeleted } = useAuth();
  const sync = useSync();
  const billing = useBilling();
  const locked = billing.locked;
  const paid = isPaid(session);
  // After the paid time runs out the bank is still asked for a few days: turning
  // that off has to stay at hand, not hide behind the plans.
  const renewing = !!session?.autoRenew && !!session.paidUntil;
  const subscriptionMenu = () => {
    if (!session) return;
    const date = new Date(session.paidUntil!).toLocaleDateString(lang);
    menu({
      title: t('cab.subscription'),
      // the date and renewal moved here from the row, which keeps one short line
      subtitle: paid
        ? t(session.autoRenew ? 'cab.subUntilRenew' : 'cab.subUntil', { date })
        : t('cab.subEndedRenew', { date }),
      items: [...(paid ? [] : [{ label: t('cab.subscribe'), onClick: () => billing.open() }]), {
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
  const deleteAsk = async () => {
    if (!session) return;
    const ok = await confirm({ title: t('cab.deleteTitle'), message: t('cab.deleteMsg'), confirmText: t('cab.deleteYes'), tone: 'danger', icon: trashOutline });
    if (!ok) return;
    try {
      await deleteAccount(session.token);
      forgetDeleted();
    } catch {
      presentToast({ message: t('cab.deleteFailed'), duration: 3000, color: 'danger', position: 'top' });
    }
  };
  const syncMenu = () => {
    const items = [{ label: t('sync.now'), onClick: sync.syncNow }];
    if (sync.status === 'broken') items.unshift({ label: t('sync.restore'), onClick: sync.restoreFromCloud });
    menu({
      title: t('sync.title'),
      subtitle: [
        syncState(),
        ...sync.rejected.map(r => t('sync.rejectedItem', { reason: t(r.error === 'too_large' ? 'sync.tooLarge' : 'sync.refused') })),
      ].join(' · '),
      items,
    });
  };
  const syncState = () => {
    if (sync.status === 'broken') return t('sync.broken');
    if (sync.status === 'upgrade') return t('sync.upgrade');
    if (sync.rejected.length) return t('sync.rejected', { n: sync.rejected.length });
    if (sync.status === 'offline') return sync.pending ? t('sync.offlineN', { n: sync.pending }) : t('sync.offline');
    if (sync.status === 'error') return t('sync.error');
    if (sync.status === 'syncing') return t('sync.syncing');
    if (sync.pending) return t('sync.pending', { n: sync.pending });
    return t('sync.done');
  };
  const syncBad = sync.status === 'broken' || sync.status === 'error' || sync.status === 'upgrade' || sync.rejected.length > 0;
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
  const links = siteLinks(lang);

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
            <IonItem button detail onClick={openLangPicker} lines="full">
              <IonIcon icon={languageOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('lang.changeItem')}</IonLabel>
            </IonItem>
            <IonItem button detail onClick={() => setUnitsOpen(true)} lines={session ? 'full' : 'none'}>
              <IonIcon icon={resizeOutline} slot="start" className="cabinet-menu-icon" />
              <IonLabel>{t('units.title')}</IonLabel>
              <span slot="end" className="cabinet-row-value">{units.imperial ? 'ft' : units.fieldU} · {currencySymbol(currency)}</span>
            </IonItem>
            {/* unlimited plan: the state only, nothing to buy or renew */}
            {session?.unlimited && session.billingEnabled !== false && (
              <IonItem lines="full">
                <IonIcon icon={cardOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.subscription')}</IonLabel>
                <span slot="end" className="cabinet-sub-state cabinet-sub-state--paid">{t('cab.subUnlimited')}</span>
              </IonItem>
            )}
            {session && !noSubscription(session) && <>
              {/* one line like the other rows: the state on the right, the whole row opens it */}
              <IonItem button detail onClick={paid || renewing ? subscriptionMenu : () => billing.open()} lines="full">
                <IonIcon icon={cardOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.subscription')}</IonLabel>
                <span slot="end" className={`cabinet-sub-state cabinet-sub-state--${paid ? 'paid' : locked ? 'none' : 'trial'}`}>
                  {paid
                    ? t('cab.subPaidShort', { plan: capitalize(t(`pay.planName.${session.plan ?? 'month'}`)), date: shortDate(session.paidUntil!, lang) })
                    : locked ? t('cab.subNone') : t('cab.subTrial', { date: shortDate(session.trialEndsAt, lang) })}
                </span>
              </IonItem>
            </>}
            {/* what is in the cloud: shown only when signed in to a server */}
            {sync.status !== 'off' && (
              <IonItem button detail onClick={syncMenu} lines="full">
                <IonIcon icon={cloudOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('sync.title')}</IonLabel>
                <span slot="end" className={`cabinet-sub-state cabinet-sub-state--${syncBad ? 'none' : 'trial'}`}>{syncState()}</span>
              </IonItem>
            )}
            {/* last row of the same card, in red; signing out still asks first */}
            {session && (
              <IonItem button detail={false} onClick={signOutAsk} lines="none" className="cabinet-logout">
                <IonIcon icon={logOutOutline} slot="start" className="cabinet-menu-icon" />
                <IonLabel>{t('cab.logout')}</IonLabel>
              </IonItem>
            )}
          </IonList>

          {/* documents and the site, then account deletion: required to exist, kept out of the menu */}
          <nav className="cabinet-footer">
            <a href={links.privacy} target="_blank" rel="noopener noreferrer">{t('cab.privacy')}</a>
            <a href={links.offer} target="_blank" rel="noopener noreferrer">{t('cab.offer')}</a>
            <a href={links.contacts} target="_blank" rel="noopener noreferrer">{t('cab.contacts')}</a>
            <a href={links.home} target="_blank" rel="noopener noreferrer">{t('cab.site', { host: siteHost })}</a>
            {session && (
              <button type="button" className="cabinet-footer__delete" onClick={deleteAsk}>
                <IonIcon icon={trashOutline} />{t('cab.delete')}
              </button>
            )}
          </nav>
        </div>
        <UnitsSheet
          isOpen={unitsOpen}
          currency={currency}
          onCurrency={() => setCurrencyOpen(true)}
          onClose={() => setUnitsOpen(false)}
        />
        <CurrencySheet
          isOpen={currencyOpen}
          current={currency}
          onPick={c => { saveCurrency(c); setCurrencyOpen(false); }}
          onClose={() => setCurrencyOpen(false)}
        />
      </IonContent>
    </AdaptivePage>
  );
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «12 дек.» — short enough for the right side of a menu row */
const shortDate = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short' });

export default Cabinet;
