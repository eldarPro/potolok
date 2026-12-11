import React from 'react';
import { IonModal } from '@ionic/react';
import './BottomSheet.css';

interface Props {
  isOpen: boolean;
  /** Called once the sheet is gone, however it was closed (swipe, backdrop, code) */
  onClose: () => void;
  onDidPresent?: () => void;
  /** The sheet's own class for its look; the shared shell comes from `.sheet` */
  className?: string;
  /** false — the sheet lays out and scrolls its own body (a fixed --height and a list inside) */
  scroll?: boolean;
  children: React.ReactNode;
}

/**
 * The app's bottom sheet: swipe down to close, height of its content.
 * Inside, `.sheet__content` / `.sheet__title` / `.sheet__sub` give the usual padding and headings.
 */
const BottomSheet: React.FC<Props> = ({ isOpen, onClose, onDidPresent, className, scroll = true, children }) => (
  <IonModal
    isOpen={isOpen}
    onDidDismiss={onClose}
    onDidPresent={onDidPresent}
    breakpoints={[0, 1]}
    initialBreakpoint={1}
    className={className ? `sheet ${className}` : 'sheet'}
  >
    {/* never taller than the screen above the keyboard: a long sheet scrolls inside instead of
        running off the top. The scroll-host class tells Ionic's swipe gesture to let it scroll. */}
    {scroll ? <div className="sheet__scroll ion-content-scroll-host">{children}</div> : children}
  </IonModal>
);

export default BottomSheet;
