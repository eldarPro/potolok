import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonList, IonItem, IonLabel, IonSelect, IonSelectOption } from '@ionic/react';
import { NicheItem, NicheType, NicheUnit } from '../../types';
import { loadNiches, upsertNiche } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import { useCatalogForm } from './useCatalogForm';
import { PriceFormPage, TitleField, PriceField, DescriptionField } from './PriceFormPage';
import './NicheForm.css';

const empty = (): Omit<NicheItem, 'id'> => ({
  title: '', unit: 'perimeter', price: 0, priceInstall: 0, description: '',
  type: 'curtain', priceCap: 0, priceInstallCap: 0, priceCorner: 0, priceInstallCorner: 0,
  priceCornice: 0, priceInstallCornice: 0, priceCurve: 0, priceInstallCurve: 0,
});

const UNITS: NicheUnit[] = ['perimeter', 'pcs'];
const TYPES: NicheType[] = ['curtain', 'cornice'];

type PriceKey = 'priceCap' | 'priceInstallCap' | 'priceCorner' | 'priceInstallCorner' | 'priceCornice' | 'priceInstallCornice' | 'priceCurve' | 'priceInstallCurve';

const NicheForm: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const { form, set, isNew, error, submit } = useCatalogForm({ load: loadNiches, save: upsertNiche, empty });

  // A niche's add-ons — end caps, corners, curved work, the cornice — each with a client
  // price and the installer's pay, as on every price-list item
  const u = useUnits();
  const priceGroup = (title: string, hint: string, client: PriceKey, install: PriceKey, unit: string, dim?: 'm') => (
    <>
      <div className="nf-group">
        <div className="nf-group__title">{title}</div>
        <div className="nf-group__hint">{hint}</div>
      </div>
      <IonList inset>
        <PriceField dim={dim} label={t('prf.client', { cur: money.sym, unit })} value={form[client] ?? 0} onChange={v => set(client, v)} />
        <PriceField dim={dim} label={t('prf.crew', { cur: money.sym, unit })} value={form[install] ?? 0} onChange={v => set(install, v)} />
      </IonList>
    </>
  );

  const mainUnit = form.unit === 'pcs' ? t('unit.pcs') : u.lenU;
  const mainDim = form.unit === 'pcs' ? undefined : 'm';

  return (
    <PriceFormPage kind="niche" isNew={isNew} backHref="/price-list/niches" error={error} onSave={submit}>
      <IonList inset className="blue-hero-overlap">
        <TitleField value={form.title} onChange={v => set('title', v)} />
        <IonItem>
          <IonLabel position="stacked">{t('af.unit')}</IonLabel>
          <IonSelect value={form.unit} onIonChange={e => set('unit', e.detail.value)}>
            {UNITS.map(u => (
              <IonSelectOption key={u} value={u}>
                {u === 'perimeter' ? t('nf.unitPerimeter') : t('nf.unitPcs')}
              </IonSelectOption>
            ))}
          </IonSelect>
        </IonItem>
        <PriceField dim={mainDim} label={t('prf.client', { cur: money.sym, unit: mainUnit })} value={form.price} onChange={v => set('price', v)} />
        <PriceField dim={mainDim} label={t('prf.crew', { cur: money.sym, unit: mainUnit })} value={form.priceInstall} onChange={v => set('priceInstall', v)} />
        {form.unit === 'perimeter' && (
          <IonItem>
            <IonLabel position="stacked">{t('nf.type')}</IonLabel>
            <IonSelect value={form.type} onIonChange={e => set('type', e.detail.value)} interface="action-sheet">
              {TYPES.map(ty => (
                <IonSelectOption key={ty} value={ty}>
                  {ty === 'curtain' ? t('nf.typeCurtain') : t('nf.typeCornice')}
                </IonSelectOption>
              ))}
            </IonSelect>
          </IonItem>
        )}
        <DescriptionField value={form.description} onChange={v => set('description', v)} />
      </IonList>

      {form.unit === 'perimeter' && <>
        {priceGroup(t('nf.capGroup'), t('nf.capHint'), 'priceCap', 'priceInstallCap', t('unit.pcs'))}
        {priceGroup(t('nf.cornerGroup'), t('nf.cornerHint'), 'priceCorner', 'priceInstallCorner', t('unit.pcs'))}
        {priceGroup(t('nf.curveGroup'), t('nf.curveHint'), 'priceCurve', 'priceInstallCurve', u.lenU, 'm')}
        {form.type === 'cornice' && priceGroup(t('nf.corniceGroup'), t('nf.corniceHint'), 'priceCornice', 'priceInstallCornice', u.lenU, 'm')}
      </>}
    </PriceFormPage>
  );
};

export default NicheForm;
