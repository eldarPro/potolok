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
  children: React.ReactNode;
}

/**
 * The app's bottom sheet: swipe down to close, height of its content.
 * Inside, `.sheet__content` / `.sheet__title` / `.sheet__sub` give the usual padding and headings.
 */
const BottomSheet: React.FC<Props> = ({ isOpen, onClose, onDidPresent, className, children }) => (
  <IonModal
    isOpen={isOpen}
    onDidDismiss={onClose}
    onDidPresent={onDidPresent}
    breakpoints={[0, 1]}
    initialBreakpoint={1}
    className={className ? `sheet ${className}` : 'sheet'}
  >
    {children}
  </IonModal>
);

export default BottomSheet;
