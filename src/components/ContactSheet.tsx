import React from 'react';
import { IonIcon, useIonToast } from '@ionic/react';
import { callOutline, chatbubbleOutline, locationOutline, logoWhatsapp, navigateOutline, paperPlaneOutline, readerOutline } from 'ionicons/icons';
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

  // Card header: what it is, the value itself, and Copy on the same line
  const head = (icon: string, label: string, value: string, copyText: string) => (
    <div className="contact-sheet__head">
      <IonIcon icon={icon} />
      <div><small>{label}</small>{value}</div>
      <button type="button" className="contact-sheet__copy" onClick={() => copy(copyText)}>{t('pd.copy')}</button>
    </div>
  );

  const row = (icon: string, label: React.ReactNode, href: string, cls = '', external = false) => (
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
    </div>
  );

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} className="contact-sheet">
      <div className="sheet__content">
        <div className="sheet__title">{projectTitle(project) || t('pd.project')}</div>
        {project.notes && (
          <div className="contact-sheet__note">
            <IonIcon icon={readerOutline} />
            <span>{project.notes}</span>
          </div>
        )}
        {tel && (
          <div className="contact-sheet__group">
            {head(callOutline, t('np.phone'), project.phone, project.phone)}
            {row(callOutline, t('pd.call'), `tel:${tel}`)}
            {wa && row(logoWhatsapp, 'WhatsApp', wa, 'contact-sheet__icon--wa', true)}
            {tg && row(paperPlaneOutline, 'Telegram', tg, 'contact-sheet__icon--tg', true)}
            {row(chatbubbleOutline, 'SMS', `sms:${tel}`)}
          </div>
        )}
        {address && (
          <div className="contact-sheet__group">
            {head(locationOutline, t('np.address'), address, place)}
            {row(
              navigateOutline,
              <>{t('pd.route')}{access && <small>{access}</small>}</>,
              mapsUrl(address, project.geo),
              '',
              true,
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};

export default ContactSheet;
