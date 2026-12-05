import AdaptivePage from '../../components/AdaptivePage';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonButtons, IonBackButton, IonFooter, IonList, IonItem, IonLabel, IonInput, IonTextarea,
  IonText, useIonRouter,
} from '@ionic/react';
import { useParams } from 'react-router-dom';
import { chevronBackOutline } from 'ionicons/icons';
import { AdditionalService } from '../../types';
import ActionButton from '../../components/ActionButton';
import PriceInput from '../../components/PriceInput';
import { loadServices, upsertService } from '../../lib/storage';
import { uuid } from '../../lib/uuid';
import { useT } from '../../lib/i18n';

type FormState = Omit<AdditionalService, 'id'>;

const empty = (): FormState => ({ title: '', price: 0, priceInstall: 0, description: '' });

const ServiceForm: React.FC = () => {
  const { t } = useT();
  const { id } = useParams<{ id?: string }>();
  const router = useIonRouter();
  const isNew = !id;
  const [form, setForm] = useState<FormState>(empty());
  const [error, setError] = useState('');

  useEffect(() => {
    if (id) {
      const found = loadServices().find(i => i.id === id);
      if (found) {
        const { id: _id, ...rest } = found;
        setForm(rest);
      }
    }
  }, [id]);

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const handleSave = () => {
    if (!form.title.trim()) { setError(t('cf.errorTitle')); return; }
    upsertService({ id: id ?? uuid(), ...form, title: form.title.trim() });
    router.goBack();
  };

  return (
    <AdaptivePage layout="form">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref="/price-list/services" />
          </IonButtons>
          <IonTitle>{t(`prf.${isNew ? 'new' : 'edit'}.service`)}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="blue-page">
        <div className="blue-hero" />
        <IonList inset className="blue-hero-overlap">
          <IonItem>
            <IonLabel position="stacked">{t('cf.name')}</IonLabel>
            <IonInput value={form.title} onIonInput={e => { set('title', e.detail.value ?? ''); setError(''); }} clearInput />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">{t('prf.clientPlain')}</IonLabel>
            <PriceInput value={form.price} onChange={v => set('price', v)} />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">{t('prf.crewPlain')}</IonLabel>
            <PriceInput value={form.priceInstall} onChange={v => set('priceInstall', v)} />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">{t('sf.description')}</IonLabel>
            <IonTextarea
              value={form.description}
              onIonInput={e => set('description', e.detail.value ?? '')}
              rows={3}
              placeholder={t('sf.optional')}
            />
          </IonItem>
        </IonList>

        {error && (
          <div style={{ padding: '0 32px' }}>
            <IonText color="danger"><small>{error}</small></IonText>
          </div>
        )}

      </IonContent>

      <IonFooter className="price-form-footer">
        <ActionButton solid onClick={handleSave}>
          {isNew ? t('common.add') : t('common.save')}
        </ActionButton>
      </IonFooter>
    </AdaptivePage>
  );
};

export default ServiceForm;
