import React from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { eyeOutline, paperPlaneOutline, downloadOutline } from 'ionicons/icons';
import BottomSheet from './BottomSheet';
import { useT } from '../lib/i18n';
import './DocActions.css';

/**
 * Sending a document (estimate, order…) the same way everywhere: two labelled buttons at
 * the bottom — «Проверить» opens the very PDF page by page, «Отправить PDF» shares it at once —
 * and in the preview, «Сохранить» and «Отправить».
 */

export type DocBusy = '' | 'preview' | 'send' | 'save';
/** 'worker' — the crew's side: green instead of blue */
export type DocTone = 'client' | 'worker';

export const DocActionBar: React.FC<{
  busy: DocBusy;
  /** inside a sheet that places the bar itself: no background, border or padding of its own */
  bare?: boolean;
  disabled?: boolean;
  tone?: DocTone;
  sendLabel?: string;
  onPreview: () => void;
  onSend: () => void;
}> = ({ busy, bare, disabled, tone = 'client', sendLabel, onPreview, onSend }) => {
  const { t } = useT();
  return (
    <div className={`doc-bar${bare ? ' doc-bar--bare' : ''}`}>
      <button className="doc-btn" disabled={disabled || !!busy} onClick={onPreview}>
        {busy === 'preview' ? <IonSpinner name="crescent" /> : <IonIcon icon={eyeOutline} />}
        {t('ws.preview')}
      </button>
      <button className={`doc-btn doc-btn--main doc-btn--${tone}`} disabled={disabled || !!busy} onClick={onSend}>
        {busy === 'send' ? <IonSpinner name="crescent" /> : <IonIcon icon={paperPlaneOutline} />}
        {sendLabel ?? t('ws.send')}
      </button>
    </div>
  );
};

export const DocPreviewSheet: React.FC<{
  pages: string[] | null;
  /** «Так увидит клиент» */
  title: string;
  fileName: string;
  busy: DocBusy;
  tone?: DocTone;
  onClose: () => void;
  onSend: () => void;
  onSave?: () => void;
}> = ({ pages, title, fileName, busy, tone = 'client', onClose, onSend, onSave }) => {
  const { t } = useT();
  return (
    <BottomSheet isOpen={!!pages} onClose={onClose} className="doc-preview">
      {pages && (
        <div className="doc-preview__content">
          <div className="sheet__handle" />
          <div className="doc-preview__title">{title}</div>
          <div className="doc-preview__sub">{fileName}</div>
          {pages.map((src, i) => (
            <figure key={i} className="doc-preview__page">
              <img src={src} alt={t('ws.page', { n: i + 1, total: pages.length })} />
              <figcaption>{t('ws.page', { n: i + 1, total: pages.length })}</figcaption>
            </figure>
          ))}
          <div className="doc-bar doc-bar--sticky">
            {onSave && (
              <button className="doc-btn doc-btn--grow" disabled={!!busy} onClick={onSave}>
                {busy === 'save' ? <IonSpinner name="crescent" /> : <IonIcon icon={downloadOutline} />}
                {t('doc.save')}
              </button>
            )}
            <button className={`doc-btn doc-btn--main doc-btn--${tone}`} disabled={!!busy} onClick={onSend}>
              {busy === 'send' ? <IonSpinner name="crescent" /> : <IonIcon icon={paperPlaneOutline} />}
              {t('doc.send')}
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
