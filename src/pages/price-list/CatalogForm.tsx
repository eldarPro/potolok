import React from 'react';
import { IonList, IonItem, IonLabel, IonToggle, IonSelect, IonSelectOption } from '@ionic/react';
import { CatalogItem, FabricFinish, ProfileKind } from '../../types';
import { fabricFinish, profileKind } from '../../lib/fabric';
import { loadFabrics, upsertFabric, loadProfiles, upsertProfile } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';

interface Props {
  category: 'fabrics' | 'profiles';
}

const FINISHES: FabricFinish[] = ['matte', 'satin', 'gloss'];
const PROFILE_KINDS: ProfileKind[] = ['standard', 'shadow', 'floating', 'gapless'];

const empty = (): Omit<CatalogItem, 'id'> => ({
  title: '', price: 0, priceCorner: 0, priceInstall: 0, priceInstallCorner: 0,
  isDefault: false, color: '#ffffff', description: '',
});

const CatalogForm: React.FC<Props> = ({ category }) => {
  const { t } = useT();
  const fabric = category === 'fabrics';

  const { form, set, isNew, error, submit } = useCatalogForm<CatalogItem>({
    load: fabric ? loadFabrics : loadProfiles,
    empty,
    // an item from before these fields shows what its title suggests
    fromStored: stored => ({
      ...empty(), ...stored,
      ...(fabric ? { finish: fabricFinish(stored) } : { profileKind: profileKind(stored) }),
    }),
    // a new item's look follows its title unless picked by hand
    save: item => fabric
      ? upsertFabric({ ...item, finish: item.finish ?? fabricFinish(item) })
      : upsertProfile({ ...item, profileKind: item.profileKind ?? profileKind(item) }),
  });

  const unit = t(fabric ? 'unit.sqm' : 'unit.m');
  const corner = fabric ? t('prf.extraCorner') : t('unit.corner');

  return (
    <PriceFormPage kind={fabric ? 'fabric' : 'profile'} isNew={isNew} backHref={`/price-list/${category}`} error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />
        <PriceField label={t('prf.client', { unit })} value={form.price} onChange={v => set('price', v)} />
        <PriceField label={t('prf.client', { unit: corner })} value={form.priceCorner} onChange={v => set('priceCorner', v)} />
        <PriceField label={t('prf.crew', { unit })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        <PriceField label={t('prf.crew', { unit: corner })} value={form.priceInstallCorner} onChange={v => set('priceInstallCorner', v)} />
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
            <IonLabel position="stacked">{t('cf.profileKind')}</IonLabel>
            <IonSelect
              value={form.profileKind ?? profileKind(form)}
              onIonChange={e => set('profileKind', e.detail.value as ProfileKind)}
            >
              {PROFILE_KINDS.map(k => <IonSelectOption key={k} value={k}>{t(`cf.pk.${k}`)}</IonSelectOption>)}
            </IonSelect>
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
          <IonLabel>{t('cf.isDefault')}</IonLabel>
          <IonToggle slot="end" checked={form.isDefault} onIonChange={e => set('isDefault', e.detail.checked)} />
        </IonItem>
        <DescriptionField last value={form.description} onChange={v => set('description', v)} />
      </IonList>
    </PriceFormPage>
  );
};

export default CatalogForm;
