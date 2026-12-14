import React from 'react';
import { useMoney } from '../../lib/money';
import { IonList, IonItem, IonLabel, IonSelect, IonSelectOption } from '@ionic/react';
import { Accessory } from '../../types';
import { loadAccessories, upsertAccessory } from '../../lib/storage';
import { accessoryUnits } from '../../lib/customItems';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';

const AccessoryForm: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const empty = (): Omit<Accessory, 'id'> => ({ title: '', price: 0, priceInstall: 0, unit: t('unit.pcs'), description: '' });
  const { form, set, isNew, error, submit } = useCatalogForm({ load: loadAccessories, save: upsertAccessory, empty });

  return (
    <PriceFormPage kind="accessory" isNew={isNew} backHref="/price-list/accessories" error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />
        <IonItem>
          <IonLabel position="stacked">{t('af.unit')}</IonLabel>
          <IonSelect value={form.unit} onIonChange={e => set('unit', e.detail.value)}>
            {accessoryUnits(t, form.unit).map(u => <IonSelectOption key={u} value={u}>{u}</IonSelectOption>)}
          </IonSelect>
        </IonItem>
        <PriceField label={t('prf.client', { cur: money.sym, unit: form.unit })} value={form.price} onChange={v => set('price', v)} />
        <PriceField label={t('prf.crew', { cur: money.sym, unit: form.unit })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        <DescriptionField value={form.description} onChange={v => set('description', v)} />
      </IonList>
    </PriceFormPage>
  );
};

export default AccessoryForm;
