import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonList, IonItem, IonLabel, IonToggle, IonSelect, IonSelectOption } from '@ionic/react';
import { CatalogItem, FabricFinish } from '../../types';
import { fabricFinish, takesInsert } from '../../lib/fabric';
import { loadFabrics, upsertFabric, loadProfiles, upsertProfile } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import HelpHint from '../../components/HelpHint';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';

interface Props {
  category: 'fabrics' | 'profiles';
}

const FINISHES: FabricFinish[] = ['matte', 'satin', 'gloss'];

const empty = (): Omit<CatalogItem, 'id'> => ({
  title: '', price: 0, priceCorner: 0, priceInstall: 0, priceInstallCorner: 0,
  isDefault: false, color: '#ffffff', description: '',
});

const CatalogForm: React.FC<Props> = ({ category }) => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const fabric = category === 'fabrics';

  const { form, set, isNew, error, submit } = useCatalogForm<CatalogItem>({
    load: fabric ? loadFabrics : loadProfiles,
    empty,
    // an item from before these fields shows what its title suggests
    fromStored: stored => ({
      ...empty(), ...stored,
      ...(fabric ? { finish: fabricFinish(stored) } : { insertGroove: takesInsert(stored) }),
    }),
    // a new item's look and insert groove follow its title unless set by hand
    save: item => fabric
      ? upsertFabric({ ...item, finish: item.finish ?? fabricFinish(item) })
      : upsertProfile({ ...item, insertGroove: takesInsert(item) }),
  });

  const unit = fabric ? u.areaU : u.lenU;
  const dim = fabric ? 'm2' : 'm';
  const corner = fabric ? t('prf.extraCorner') : t('unit.corner');

  return (
    <PriceFormPage kind={fabric ? 'fabric' : 'profile'} isNew={isNew} backHref={`/price-list/${category}`} error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />
        <PriceField dim={dim} label={t('prf.client', { cur: money.sym, unit })} value={form.price} onChange={v => set('price', v)} />
        <PriceField label={t('prf.client', { cur: money.sym, unit: corner })} value={form.priceCorner} onChange={v => set('priceCorner', v)}
          help={fabric && <HelpHint title={t('help.cornersTitle')}>{t('help.corners')}</HelpHint>} />
        <PriceField dim={dim} label={t('prf.crew', { cur: money.sym, unit })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        <PriceField label={t('prf.crew', { cur: money.sym, unit: corner })} value={form.priceInstallCorner} onChange={v => set('priceInstallCorner', v)} />
        {fabric ? (
          <IonItem>
            <IonLabel position="stacked">{t('cf.finish')}</IonLabel>
            <IonSelect
              value={form.finish ?? fabricFinish(form)}
              onIonChange={e => set('finish', e.detail.value as FabricFinish)}
            >
              {FINISHES.map(f => <IonSelectOption key={f} value={f}>{t(`cf.finish.${f}`)}</IonSelectOption>)}
            </IonSelect>
          </IonItem>
        ) : (
          <IonItem>
            <IonLabel>
              {t('cf.insertGroove')}
              <HelpHint title={t('cf.insertGroove')}>{t('cf.grooveHint')}</HelpHint>
            </IonLabel>
            <IonToggle slot="end" checked={takesInsert(form)} onIonChange={e => set('insertGroove', e.detail.checked)} />
          </IonItem>
        )}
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
            <HelpHint title={t('cf.isDefault')}>{t(fabric ? 'help.defaultFabric' : 'help.defaultProfile')}</HelpHint>
          </IonLabel>
          <IonToggle slot="end" checked={form.isDefault} onIonChange={e => set('isDefault', e.detail.checked)} />
        </IonItem>
        <DescriptionField last value={form.description} onChange={v => set('description', v)} />
      </IonList>
    </PriceFormPage>
  );
};

export default CatalogForm;
