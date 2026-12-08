import AdaptivePage from '../components/AdaptivePage';
import React, { useEffect, useRef, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonList, IonItem, IonLabel, IonInput, IonButton, IonIcon,
  IonButtons, IonBackButton, IonToast,
} from '@ionic/react';
import {
  personOutline, callOutline, businessOutline,
  locationOutline, mailOutline,
  chevronBackOutline, cameraOutline, addOutline,
} from 'ionicons/icons';
import { useHistory } from 'react-router-dom';
import { MasterProfile } from '../types';
import { loadMasterProfile, saveMasterProfile } from '../lib/storage';
import { fileToDataUrl, squareLogo } from '../lib/image';
import { letterhead } from '../lib/letterhead';
import { useMenu } from '../components/Dialogs';
import { useT } from '../lib/i18n';
import './Cabinet.css';

const Profile: React.FC = () => {
  const { t } = useT();
  const history = useHistory();
  const [form, setForm] = useState<MasterProfile>(loadMasterProfile());
  const [toastMsg, setToastMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const menu = useMenu();

  useEffect(() => {
    setForm(loadMasterProfile());
  }, []);

  const set = <K extends keyof MasterProfile>(field: K, value: string) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const handleSave = () => {
    const saved: MasterProfile = {
      name: form.name.trim(),
      company: form.company.trim(),
      phone: form.phone.trim(),
      city: form.city.trim(),
      email: form.email.trim(),
      ...(form.logo ? { logo: form.logo } : {}),
    };
    saveMasterProfile(saved);
    setToastMsg(t('prof.saved'));
    setTimeout(() => history.goBack(), 1200);
  };

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const logo = await squareLogo(await fileToDataUrl(file));
      setForm(prev => ({ ...prev, logo }));
    } catch {
      setToastMsg(t('prof.logoFail'));
    }
  };

  // with a logo a tap offers to replace or remove it; without one it opens the picker
  const logoTap = () => {
    if (!form.logo) { fileRef.current?.click(); return; }
    menu({
      title: t('prof.logo'),
      items: [
        { icon: cameraOutline, label: t('prof.logoChange'), onClick: () => fileRef.current?.click() },
        { label: t('prof.logoRemove'), danger: true, onClick: () => setForm(prev => ({ ...prev, logo: undefined })) },
      ],
    });
  };

  const head = letterhead(form);

  return (
    <AdaptivePage inTabs layout="form">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref="/tabs/cabinet" />
          </IonButtons>
          <IonTitle>{t('prof.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="cabinet-content">
        <div className="blue-hero profile-hero">
          <button type="button" className={`profile-logo${form.logo ? ' profile-logo--set' : ''}`} onClick={logoTap} aria-label={t('prof.logo')}>
            {form.logo ? <img src={form.logo} alt="" /> : <IonIcon icon={addOutline} />}
            <span className="profile-logo__badge"><IonIcon icon={cameraOutline} /></span>
          </button>
          <span className="profile-logo__hint">{t(form.logo ? 'prof.logoTapToChange' : 'prof.logo')}</span>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        <IonList inset className="blue-hero-overlap">
          <IonItem>
            <IonIcon icon={personOutline} slot="start" color="medium" />
            <IonLabel position="stacked">{t('prof.fullName')}</IonLabel>
            <IonInput
              value={form.name}
              onIonInput={e => set('name', e.detail.value ?? '')}
              placeholder={t('prof.namePH')}
              clearInput
            />
          </IonItem>
          <IonItem>
            <IonIcon icon={businessOutline} slot="start" color="medium" />
            <IonLabel position="stacked">{t('prof.company')}</IonLabel>
            <IonInput
              value={form.company}
              onIonInput={e => set('company', e.detail.value ?? '')}
              placeholder={t('prof.companyPH')}
              clearInput
            />
          </IonItem>
          <IonItem>
            <IonIcon icon={callOutline} slot="start" color="medium" />
            <IonLabel position="stacked">{t('prof.phone')}</IonLabel>
            <IonInput
              value={form.phone}
              onIonInput={e => set('phone', e.detail.value ?? '')}
              type="tel"
              placeholder={t('np.phonePH')}
            />
          </IonItem>
          <IonItem>
            <IonIcon icon={locationOutline} slot="start" color="medium" />
            <IonLabel position="stacked">{t('prof.city')}</IonLabel>
            <IonInput
              value={form.city}
              onIonInput={e => set('city', e.detail.value ?? '')}
              placeholder={t('prof.cityPH')}
              clearInput
            />
          </IonItem>
          <IonItem lines="none">
            <IonIcon icon={mailOutline} slot="start" color="medium" />
            <IonLabel position="stacked">{t('prof.email')}</IonLabel>
            <IonInput
              value={form.email}
              onIonInput={e => set('email', e.detail.value ?? '')}
              type="email"
              placeholder={t('prof.emailPH')}
            />
          </IonItem>
        </IonList>

        {/* the letterhead the client will see on the estimate */}
        {head && (
          <div className="profile-preview">
            <div className="profile-preview__title">{t('prof.preview')}</div>
            <div className="profile-preview__head">
              {head.logo && <img src={head.logo} alt="" />}
              <div>
                <b>{head.title}</b>
                {head.lines.map(l => <span key={l}>{l}</span>)}
              </div>
            </div>
          </div>
        )}

        <div className="cabinet-actions" style={{ padding: '0 16px 16px' }}>
          <IonButton expand="block" onClick={handleSave}>{t('common.save')}</IonButton>
          <IonButton expand="block" fill="outline" onClick={() => history.goBack()}>{t('common.cancel')}</IonButton>
        </div>

        <IonToast
          isOpen={!!toastMsg}
          onDidDismiss={() => setToastMsg('')}
          message={toastMsg}
          duration={1800}
          position="bottom"
        />
      </IonContent>
    </AdaptivePage>
  );
};

export default Profile;
