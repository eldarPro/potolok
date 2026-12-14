import AdaptivePage from '../../components/AdaptivePage';
import React from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonButtons, IonBackButton, IonFooter, IonItem, IonLabel, IonInput, IonTextarea,
  IonText,
} from '@ionic/react';
import { chevronBackOutline } from 'ionicons/icons';
import ActionButton from '../../components/ActionButton';
import PriceInput from '../../components/PriceInput';
import { unitFactor } from '../../lib/units';
import { useT } from '../../lib/i18n';

interface PageProps {
  /** Key suffix after `prf.new.` / `prf.edit.`, e.g. 'niche' */
  kind: string;
  isNew: boolean;
  backHref: string;
  error: string;
  onSave: () => void;
  children: React.ReactNode;
}

// Header, blue hero, error line and save button around a form's fields
export const PriceFormPage: React.FC<PageProps> = ({ kind, isNew, backHref, error, onSave, children }) => {
  const { t } = useT();
  return (
    <AdaptivePage layout="form">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref={backHref} />
          </IonButtons>
          <IonTitle>{t(`prf.${isNew ? 'new' : 'edit'}.${kind}`)}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="blue-page">
        <div className="blue-hero" />
        {children}

        {error && (
          <div style={{ padding: '0 32px' }}>
            <IonText color="danger"><small>{error}</small></IonText>
          </div>
        )}
      </IonContent>

      <IonFooter className="price-form-footer">
        <ActionButton solid onClick={onSave}>
          {isNew ? t('common.add') : t('common.save')}
        </ActionButton>
      </IonFooter>
    </AdaptivePage>
  );
};

export const TitleField: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const { t } = useT();
  return (
    <IonItem>
      <IonLabel position="stacked">{t('cf.name')}</IonLabel>
      <IonInput value={value} onIonInput={e => onChange(e.detail.value ?? '')} clearInput />
    </IonItem>
  );
};

/** `dim`: a price per metre (m²) — typed per foot (ft²) by a master in feet, stored per metre */
export const PriceField: React.FC<{ label: string; value: number; onChange: (v: number) => void; help?: React.ReactNode; dim?: 'm' | 'm2' }> = ({ label, value, onChange, help, dim }) => (
  <IonItem>
    <IonLabel position="stacked">{label}{help}</IonLabel>
    <PriceInput value={value} onChange={onChange} label={label} per={dim ? unitFactor(dim) : 1} />
  </IonItem>
);

export const DescriptionField: React.FC<{ value: string; onChange: (v: string) => void; last?: boolean }> = ({ value, onChange, last }) => {
  const { t } = useT();
  return (
    <IonItem lines={last ? 'none' : undefined}>
      <IonLabel position="stacked">{t('sf.description')}</IonLabel>
      <IonTextarea
        value={value}
        onIonInput={e => onChange(e.detail.value ?? '')}
        rows={3}
        placeholder={t('sf.optional')}
      />
    </IonItem>
  );
};
