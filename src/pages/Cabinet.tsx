import AdaptivePage from '../components/AdaptivePage';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonList, IonItem, IonLabel, IonIcon,
  useIonViewWillEnter,
} from '@ionic/react';
import {
  personOutline, barChartOutline, bookOutline, languageOutline, phonePortraitOutline, logOutOutline,
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { MasterProfile } from '../types';
import { loadMasterProfile } from '../lib/storage';
import { useT, LANGS } from '../lib/i18n';
import { useConfirm, useMenu } from '../components/Dialogs';
import { useAuth } from '../components/AuthProvider';
import { trialDate } from '../components/TrialBanner';
import { trialDaysLeft } from '../lib/auth';
import { formatE164 } from '../lib/phone';
import './Cabinet.css';

const Cabinet: React.FC = () => {
  const history = useHistory();
  const { t, lang, setLang } = useT();
  const [profile, setProfile] = useState<MasterProfile>(loadMasterProfile());
  const menu = useMenu();
  const confirm = useConfirm();
  const { session, signOut } = useAuth();
  const signOutAsk = async () => {
    const ok = await confirm({ title: t('cab.logoutTitle'), message: t('cab.logoutMsg'), confirmText: t('cab.logout'), tone: 'warning', icon: logOutOutline });
    if (ok) signOut();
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
                  <p className={trialDaysLeft(session.trialEndsAt) ? 'cabinet-trial' : 'cabinet-trial cabinet-trial--over'}>
                    {trialDaysLeft(session.trialEndsAt)
                      ? t('auth.bannerTitle', { date: trialDate(session.trialEndsAt, lang) })
                      : t('auth.trialOver')}
                  </p>
                </IonLabel>
              </IonItem>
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

export default Cabinet;
