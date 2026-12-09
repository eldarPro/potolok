import React from 'react';
import { IonIcon, useIonToast } from '@ionic/react';
import { callOutline, chatbubbleOutline, logoWhatsapp, navigateOutline, paperPlaneOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { Project } from '../types';
import { mapsUrl, projectTitle, telegramUrl, whatsappUrl } from '../lib/clientContact';
import { useT } from '../lib/i18n';
import BottomSheet from './BottomSheet';
import './ContactSheet.css';

interface Props {
  isOpen: boolean;
  project: Project;
  /** address + «подъезд 2, этаж 5», as shown in the header */
  place: string;
  onClose: () => void;
}

/** Everything the master does with the client's phone and address: call, write, route, copy */
const ContactSheet: React.FC<Props> = ({ isOpen, project, place, onClose }) => {
  const { t } = useT();
  const [toast] = useIonToast();
  const tel = (project.phone ?? '').replace(/[^\d+]/g, '');
  const wa = whatsappUrl(project.phone);
  const tg = telegramUrl(project.phone);
  const address = project.address.trim();
  const access = place.slice(address.length).replace(/^ · /, '');

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ message: t('pd.copied'), duration: 1200, position: 'top' });
    } catch { /* clipboard blocked: nothing to do */ }
  };

  const row = (icon: string, label: React.ReactNode, href: string, cls = '', copyText?: string, external = false) => (
    <div className="contact-sheet__row">
      <a
        className="contact-sheet__link"
        href={href}
        onClick={onClose}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        <span className={`contact-sheet__icon ${cls}`}><IonIcon icon={icon} /></span>
        <span className="contact-sheet__label">{label}</span>
      </a>
      {copyText && (
        <button type="button" className="contact-sheet__copy" onClick={() => copy(copyText)}>{t('pd.copy')}</button>
      )}
    </div>
  );

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} className="contact-sheet">
      <div className="sheet__content">
        <div className="sheet__title">{projectTitle(project) || t('pd.project')}</div>
        {tel && (
          <div>
            <div className="contact-sheet__head">{project.phone}</div>
            {row(callOutline, t('pd.call'), `tel:${tel}`, '', project.phone)}
            {wa && row(logoWhatsapp, 'WhatsApp', wa, 'contact-sheet__icon--wa', undefined, true)}
            {tg && row(paperPlaneOutline, 'Telegram', tg, 'contact-sheet__icon--tg', undefined, true)}
            {row(chatbubbleOutline, 'SMS', `sms:${tel}`)}
          </div>
        )}
        {address && (
          <div>
            <div className="contact-sheet__head">{address}</div>
            {row(
              navigateOutline,
              <>{t('pd.route')}{access && <small>{access}</small>}</>,
              mapsUrl(address, Capacitor.getPlatform()),
              '',
              place,
              true,
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};

export default ContactSheet;
