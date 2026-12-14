import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonList, IonItem, IonLabel, IonToggle } from '@ionic/react';
import { InsertItem } from '../../types';
import { loadInserts, upsertInsert } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import HelpHint from '../../components/HelpHint';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';
import './NicheForm.css';

const empty = (): Omit<InsertItem, 'id'> => ({
  title: '', color: '#ffffff', price: 0, priceInstall: 0, isDefault: false, description: '',
});

const InsertForm: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const { form, set, isNew, error, submit } = useCatalogForm({ load: loadInserts, save: upsertInsert, empty });
  const u = useUnits();
  const unit = u.lenU;

  return (
    <PriceFormPage kind="insert" isNew={isNew} backHref="/price-list/inserts" error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />
        <PriceField dim="m" label={t('prf.client', { cur: money.sym, unit })} value={form.price} onChange={v => set('price', v)} />
        <PriceField dim="m" label={t('prf.crew', { cur: money.sym, unit })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        <IonItem>
          <IonLabel>{t('cf.color')}</IonLabel>
          <input
            slot="end"
            type="color"
            aria-label={t('cf.color')}
            value={form.color}
            onChange={e => set('color', e.target.value)}
            style={{ width: 40, height: 30, border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
          />
        </IonItem>
        <IonItem>
          <IonLabel>
            {t('cf.isDefault')}
            <HelpHint title={t('cf.isDefault')}>{t('help.defaultInsert')}</HelpHint>
          </IonLabel>
          <IonToggle slot="end" checked={form.isDefault} onIonChange={e => set('isDefault', e.detail.checked)} />
        </IonItem>
        <DescriptionField last value={form.description} onChange={v => set('description', v)} />
      </IonList>
      <div className="nf-group">
        <div className="nf-group__title">{t('if.hintTitle')}</div>
        <div className="nf-group__hint">{t('if.hint')}</div>
      </div>
    </PriceFormPage>
  );
};

export default InsertForm;
