import React, { useContext, useEffect, useState } from 'react';
import { useMoney } from '../../lib/money';
import { IonIcon } from '@ionic/react';
import { closeOutline, searchOutline, addOutline } from 'ionicons/icons';
import { useT } from '../../lib/i18n';
import { createPortal } from 'react-dom';
import { SEARCH_FROM, AddToPriceCtx, matches, AddChoice, PICK_MENU_MAX_H } from './model';

/** `addTo` — price-list category: shows a button straight to a new item form; saving it returns here */
export const Empty: React.FC<{ text: string; sub?: string; addTo?: string }> = ({ text, sub, addTo }) => {
  const { t } = useT();
  const addToPrice = useContext(AddToPriceCtx);
  return (
    <div className="spanel__empty">
      <b>{text}</b>{sub && <span>{sub}</span>}
      {addTo && (
        <button className="spanel__empty-btn" onClick={() => addToPrice(addTo)}>
          <IonIcon icon={addOutline} />{t('sp.addToPriceList')}
        </button>
      )}
    </div>
  );
};

export const Search: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const { t } = useT();
  return (
    <label className="spanel__search">
      <IonIcon icon={searchOutline} />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={t('sp.search')} />
      {value && <button onClick={() => onChange('')}><IonIcon icon={closeOutline} /></button>}
    </label>
  );
};

const visibleArea = () => ({
  top: window.visualViewport?.offsetTop ?? 0,
  height: window.visualViewport?.height ?? window.innerHeight,
});

/**
 * Where a popover list sits: at its button (below, or above in the screen's lower half),
 * its right edge under the button's. When the screen shrinks after opening — the system
 * keyboard for the search — it hugs the top of what's still visible, so the search and
 * the first rows stay above the keyboard.
 */
export const usePopoverStyle = (anchor: DOMRect, width: number): React.CSSProperties => {
  const [openHeight] = useState(() => window.innerHeight);
  const [area, setArea] = useState(visibleArea);
  useEffect(() => {
    const update = () => setArea(visibleArea());
    const vv = window.visualViewport;
    window.addEventListener('resize', update);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
    };
  }, []);
  const left = Math.min(Math.max(8, anchor.right - width), window.innerWidth - width - 8);
  // 80 px: browser bars come and go without a keyboard
  if (area.height < openHeight - 80) {
    return { width, left, top: area.top + 8, maxHeight: Math.min(PICK_MENU_MAX_H, area.height - 16) };
  }
  const up = anchor.top > openHeight / 2;
  return {
    width,
    left,
    maxHeight: Math.min(PICK_MENU_MAX_H, (up ? anchor.top : openHeight - anchor.bottom) - 16),
    ...(up ? { bottom: window.innerHeight - anchor.top + 6 } : { top: anchor.bottom + 6 }),
  };
};

/** «What to add» under the section's «+ Add …» button: the same list for lights and niches */
const AddMenu: React.FC<{ anchor: DOMRect; choices: AddChoice[]; onClose: () => void }> = ({ anchor, choices, onClose }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  const pos = usePopoverStyle(anchor, Math.min(320, window.innerWidth - 16));
  return createPortal(
    <div className="spanel-menu">
      <div className="spanel-menu__backdrop spanel-menu__backdrop--dim" onClick={onClose} />
      <div className="spanel-menu__panel spanel-menu__panel--list" style={pos}>
        <div className="spanel-menu__title">{t('sp.whatToAdd')}</div>
        {choices.length > SEARCH_FROM && <div className="spanel-menu__search"><Search value={q} onChange={setQ} /></div>}
        <div className="spanel-menu__scroll">
          {q && !choices.some(c => matches(q, c.title)) && <Empty text={t('proj.noResults')} />}
          {choices.filter(c => matches(q, c.title)).map(c => (
            <button key={c.id} className="spanel-menu__item" disabled={c.disabled} onClick={() => { onClose(); c.onPick(); }}>
              <span className="spanel-menu__sym">{c.sym}</span>
              <span className="spanel-menu__label">{c.title}</span>
              <small className="spanel-menu__price">{c.price}</small>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

/** «+ Add light / niche» — the last row of a section's list; opens «What to add» at itself */
export const AddRow: React.FC<{ label: string; choices: AddChoice[] }> = ({ label, choices }) => {
  const [at, setAt] = useState<DOMRect | null>(null);
  return (
    <>
      <button className="spanel__addrow" onClick={e => setAt(e.currentTarget.getBoundingClientRect())}>
        <IonIcon icon={addOutline} />{label}
      </button>
      {at && <AddMenu anchor={at} choices={choices} onClose={() => setAt(null)} />}
    </>
  );
};

/** A row of what's in the room: tapping it shows it on the drawing; the sum on the right */
export const ItemRow: React.FC<{
  sym: React.ReactNode; title: string; sub: string; sum: number; on?: boolean;
  onTap?: () => void; children: React.ReactNode;
}> = ({ sym, title, sub, sum, on, onTap, children }) => {
  const money = useMoney();
  return (
  <div className={`spanel__row spanel__row--has${on ? ' spanel__row--on' : ''}`}>
    <span className="spanel__sym">{sym}</span>
    {onTap
      ? <button className="spanel__grow spanel__plain" onClick={onTap}>{title}<small>{sub}</small></button>
      : <span className="spanel__grow">{title}<small>{sub}</small></span>}
    {sum > 0 && <span className="spanel__sum">{money.fmt(sum)}</span>}
    {children}
  </div>
  );
};
