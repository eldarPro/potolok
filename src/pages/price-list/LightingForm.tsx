import AdaptivePage from '../../components/AdaptivePage';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonButtons, IonBackButton, IonList, IonItem, IonLabel, IonInput, IonTextarea,
  IonSelect, IonSelectOption, IonText, useIonRouter,
} from '@ionic/react';
import { useParams } from 'react-router-dom';
import { chevronBackOutline } from 'ionicons/icons';
import { LightingCatalogItem, LightingType } from '../../types';
import ActionButton from '../../components/ActionButton';
import { loadLightings, upsertLighting } from '../../lib/storage';
import { uuid } from '../../lib/uuid';
import { LIGHTING_TYPES, LIGHTING_META, POINT_SYMBOLS, UNIT_LABEL } from '../../lib/lighting';
import { useT } from '../../lib/i18n';

type FormState = Omit<LightingCatalogItem, 'id'>;

const empty = (): FormState => ({
  title: '', type: 'spot', placement: 'point', unit: 'pcs',
  symbol: '⊙', price: 0, priceInstall: 0, color: '#ffffff', description: '',
});

const LightingForm: React.FC = () => {
  const { t } = useT();
  const { id } = useParams<{ id?: string }>();
  const router = useIonRouter();
  const isNew = !id;
  const [form, setForm] = useState<FormState>(empty());
  const [error, setError] = useState('');

  useEffect(() => {
    if (id) {
      const found = loadLightings().find(i => i.id === id);
      if (found) {
        const { id: _id, ...rest } = found;
        setForm({ ...empty(), ...rest });
      }
    }
  }, [id]);

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const handleTypeChange = (type: LightingType) => {
    const meta = LIGHTING_META[type];
    setForm(prev => ({
      ...prev,
      type,
      placement: meta.placement,
      unit: meta.unit,
      symbol: meta.placement === 'point' ? prev.symbol || '⊙' : '—',
    }));
  };

  const handleSave = () => {
    if (!form.title.trim()) { setError(t('cf.errorTitle')); return; }
    upsertLighting({ id: id ?? uuid(), ...form, title: form.title.trim() });
    router.goBack();
  };

  const unitLabel = t(UNIT_LABEL[form.unit]);

  return (
    <AdaptivePage layout="form">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref="/price-list/lightings" />
          </IonButtons>
          <IonTitle>{isNew ? t('cf.newTitle') : t('cf.editTitle')}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="blue-page">
        <div className="blue-hero" />
        <IonList inset className="blue-hero-overlap">
          <IonItem>
            <IonLabel position="stacked">{t('cf.name')}</IonLabel>
            <IonInput value={form.title} onIonInput={e => set('title', e.detail.value ?? '')} clearInput />
          </IonItem>

          <IonItem>
            <IonLabel position="stacked">{t('lf.type')}</IonLabel>
            <IonSelect value={form.type} onIonChange={e => handleTypeChange(e.detail.value)}>
              {LIGHTING_TYPES.map(([type, meta]) => (
                <IonSelectOption key={type} value={type}>{t(meta.label)}</IonSelectOption>
              ))}
            </IonSelect>
          </IonItem>

          <IonItem>
            <IonLabel color="medium">{t('lf.placement')}</IonLabel>
            <IonText slot="end" color="medium">
              {form.placement === 'point' ? t('lf.placementPoint') : t('lf.placementPath')}
            </IonText>
          </IonItem>

          <IonItem>
            <IonLabel color="medium">{t('lf.unit')}</IonLabel>
            <IonText slot="end" color="medium">{unitLabel}</IonText>
          </IonItem>

          <IonItem>
            <IonLabel position="stacked">{t('lf.clientPrice', { unit: unitLabel })}</IonLabel>
            <IonInput type="number" value={form.price} onIonInput={e => set('price', Number(e.detail.value) || 0)} />
          </IonItem>

          <IonItem>
            <IonLabel position="stacked">{t('lf.installPrice', { unit: unitLabel })}</IonLabel>
            <IonInput type="number" value={form.priceInstall} onIonInput={e => set('priceInstall', Number(e.detail.value) || 0)} />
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

          <IonItem>
            <IonLabel>{t('lf.chartColor')}</IonLabel>
            <div slot="end" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--ion-color-medium)' }}>{form.color}</span>
              <input
                type="color"
                value={form.color}
                onChange={e => set('color', e.target.value)}
                style={{ width: 36, height: 28, border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
              />
            </div>
          </IonItem>
        </IonList>

        {/* Symbol picker — только для point */}
        {form.placement === 'point' && (
          <div style={{ padding: '0 16px 8px' }}>
            <IonText color="medium">
              <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600 }}>{t('lf.chartSymbol')}</p>
            </IonText>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {POINT_SYMBOLS.map(sym => (
                <button
                  key={sym}
                  onClick={() => set('symbol', sym)}
                  style={{
                    width: 44, height: 44, fontSize: 22, borderRadius: 10,
                    border: form.symbol === sym ? '2px solid var(--ion-color-primary)' : '2px solid var(--ion-color-light)',
                    background: form.symbol === sym ? 'rgba(56,128,255,0.1)' : 'var(--ion-color-light)',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div style={{ padding: '0 32px' }}>
            <IonText color="danger"><small>{error}</small></IonText>
          </div>
        )}

        <div style={{ padding: 16 }}>
          <ActionButton solid onClick={handleSave}>
            {isNew ? t('common.add') : t('common.save')}
          </ActionButton>
        </div>
      </IonContent>
    </AdaptivePage>
  );
};

export default LightingForm;
