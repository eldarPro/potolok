import React, { useState } from 'react';
import BottomSheet from './BottomSheet';
import { useT } from '../lib/i18n';
import './HelpHint.css';

interface Props {
  /** the sheet's heading — usually the field it explains */
  title: string;
  /** the explanation; may be a paragraph or richer content */
  children: React.ReactNode;
  /** 'dark' on the room editor's panels */
  tone?: 'light' | 'dark';
}

/**
 * «?» next to a label that isn't obvious: a tap opens a bottom sheet with the explanation
 * and «Понятно». The tap never reaches the row (a toggle or select beside the label).
 */
const HelpHint: React.FC<Props> = ({ title, children, tone = 'light' }) => {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`help-hint help-hint--${tone}`}
        aria-label={`${t('help.what')}: ${title}`}
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
      >?</button>
      <BottomSheet isOpen={open} onClose={() => setOpen(false)} className="help-sheet">
        <div className="sheet__content">
          <div className="sheet__title">{title}</div>
          <div className="help-sheet__text">{children}</div>
          <button type="button" className="help-sheet__ok" onClick={() => setOpen(false)}>{t('ins.gotIt')}</button>
        </div>
      </BottomSheet>
    </>
  );
};

export default HelpHint;
