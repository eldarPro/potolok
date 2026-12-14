import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonList, IonItem, IonLabel, IonSelect, IonSelectOption, IonText } from '@ionic/react';
import { LightingCatalogItem, LightingType } from '../../types';
import { loadLightings, upsertLighting } from '../../lib/storage';
import { LIGHTING_TYPES, LIGHTING_META, POINT_SYMBOLS, UNIT_LABEL } from '../../lib/lighting';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';

const empty = (): Omit<LightingCatalogItem, 'id'> => ({
  title: '', type: 'spot', placement: 'point', unit: 'pcs',
  symbol: '⊙', price: 0, priceInstall: 0, color: '#ffffff', description: '',
});

const LightingForm: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const { form, set, setForm, isNew, error, submit } = useCatalogForm({ load: loadLightings, save: upsertLighting, empty });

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

  const u = useUnits();
  const perM = form.unit === 'meter';
  const unitLabel = perM ? u.lenU : t(UNIT_LABEL[form.unit]);

  return (
    <PriceFormPage kind="lighting" isNew={isNew} backHref="/price-list/lightings" error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />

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

        <PriceField dim={perM ? 'm' : undefined} label={t('prf.client', { cur: money.sym, unit: unitLabel })} value={form.price} onChange={v => set('price', v)} />
        <PriceField dim={perM ? 'm' : undefined} label={t('prf.crew', { cur: money.sym, unit: unitLabel })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        <DescriptionField value={form.description} onChange={v => set('description', v)} />

        <IonItem>
          <IonLabel>{t('lf.chartColor')}</IonLabel>
          <div slot="end" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="color"
              value={form.color}
              onChange={e => set('color', e.target.value)}
              style={{ width: 36, height: 28, border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
            />
          </div>
        </IonItem>
      </IonList>

      {/* chart symbol — point lights only */}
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
    </PriceFormPage>
  );
};

export default LightingForm;
