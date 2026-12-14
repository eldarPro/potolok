import React, { useRef, useState } from 'react';
import { useMoney } from '../lib/money';
import { IonIcon } from '@ionic/react';
import { closeOutline, chevronBackOutline } from 'ionicons/icons';
import { roomItems, lineTotal } from '../lib/pricing';
import { useT } from '../lib/i18n';
import { CountBody } from './section-panel/CountBody';
import { DiagonalsBody } from './section-panel/DiagonalsBody';
import { FabricBody } from './section-panel/FabricBody';
import { LightingBody } from './section-panel/LightingBody';
import { NicheBody } from './section-panel/NicheBody';
import { ProfileBody } from './section-panel/ProfileBody';
import { META, SectionProps, SubPage, SubPageCtx, AddToPriceCtx } from './section-panel/model';
import { Empty } from './section-panel/parts';
import './SectionPanel.css';

export type { PanelSection } from './section-panel/model';

const SWIPE_PX = 30;

/**
 * Everything about the room, one section at a time, under the drawing — the
 * drawing itself is the preview: what's edited here is highlighted there, and
 * typed sizes reshape it before they're applied.
 */
const SectionPanel: React.FC<SectionProps> = props => {
  const { section, room, pricing, expanded, onExpand, onClose } = props;
  const { t } = useT();
  const money = useMoney();
  const meta = META[section];
  const touchY = useRef<number | null>(null);
  const [sub, setSub] = useState<SubPage | null>(null);

  const total = meta.kind
    ? roomItems(room, pricing).filter(i => i.kind === meta.kind || (meta.kind === 'profile' && i.kind === 'insert')).reduce((s, i) => s + lineTotal(i, 'client'), 0)
    : 0;

  const grab = {
    onTouchStart: (e: React.TouchEvent) => { touchY.current = e.touches[0].clientY; },
    onTouchEnd: (e: React.TouchEvent) => {
      if (touchY.current == null) return;
      const dy = e.changedTouches[0].clientY - touchY.current;
      touchY.current = null;
      if (dy < -SWIPE_PX) onExpand(true);
      else if (dy > SWIPE_PX) { if (expanded) onExpand(false); else onClose(); }
    },
  };

  return (
    <div className={`spanel${section === 'diagonals' ? ' spanel--last' : ''}`} style={{ '--accent': meta.color } as React.CSSProperties}>
      <div className={`spanel__head${!sub && section !== 'diagonals' ? ' spanel__head--section' : ''}`} {...grab}>
        <div className="spanel__grab" onClick={() => onExpand(!expanded)}><i /></div>
        {sub ? (
          <div className="spanel__title">
            <button className="spanel__iconbtn spanel__backbtn" onClick={sub.onBack} aria-label={t('sp.back')}>
              <IonIcon icon={chevronBackOutline} />
            </button>
            <span className="spanel__subname">
              <small>{sub.crumb}</small>
              <span>{sub.title}{sub.tag && <i className="spanel__tag">{sub.tag}</i>}</span>
            </span>
            <button className="spanel__close" onClick={onClose} aria-label={t('sp.close')}>
              <IonIcon icon={closeOutline} />
            </button>
          </div>
        ) : (
          <div className="spanel__title">
            <span className="spanel__icon" style={{ background: `${meta.color}26`, color: meta.color }}>
              <IonIcon icon={meta.icon} />
            </span>
            <span className="spanel__name">{t(meta.title)}</span>
            {total > 0 && (
              <span className="spanel__total">
                <small className="spanel__total-label">{t('sum.total')}</small>
                {money.fmt(total)}
              </span>
            )}
            <button className="spanel__close" onClick={onClose} aria-label={t('sp.close')}>
              <IonIcon icon={closeOutline} />
            </button>
          </div>
        )}
      </div>
      <AddToPriceCtx.Provider value={props.onAddToPriceList}>
      <SubPageCtx.Provider value={setSub}>
      {room.areaSqm === 0 && (section === 'diagonals' || section === 'profile' || section === 'lighting')
        ? <div className="spanel__body"><Empty text={t('mat.drawFirst')} /></div>
        : section === 'diagonals' ? <DiagonalsBody {...props} />
        : section === 'fabric' ? <FabricBody {...props} />
        : section === 'profile' ? <ProfileBody {...props} />
        : section === 'lighting' ? <LightingBody {...props} />
        : section === 'niche' ? <NicheBody {...props} />
        : <CountBody {...props} />}
      </SubPageCtx.Provider>
      </AddToPriceCtx.Provider>
    </div>
  );
};

export default SectionPanel;
