import React from 'react';
import { useMoney } from '../../lib/money';
import { IonList } from '@ionic/react';
import { AdditionalService } from '../../types';
import { loadServices, upsertService } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';

const empty = (): Omit<AdditionalService, 'id'> => ({ title: '', price: 0, priceInstall: 0, description: '' });

const ServiceForm: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const { form, set, isNew, error, submit } = useCatalogForm({ load: loadServices, save: upsertService, empty });

  return (
    <PriceFormPage kind="service" isNew={isNew} backHref="/price-list/services" error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />
        <PriceField label={t('prf.clientPlain', { cur: money.sym })} value={form.price} onChange={v => set('price', v)} />
        <PriceField label={t('prf.crewPlain', { cur: money.sym })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        <DescriptionField value={form.description} onChange={v => set('description', v)} />
      </IonList>
    </PriceFormPage>
  );
};

export default ServiceForm;
