import React, { useState } from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonIcon } from '@ionic/react';
import { checkmarkOutline } from 'ionicons/icons';
import { CatalogItem } from '../../types';
import { useT } from '../../lib/i18n';
import { SEARCH_FROM, SectionProps, matches } from './model';
import { Empty, Search } from './parts';

// ═══ Fabric ═══
export const FabricBody: React.FC<SectionProps> = ({ room, pricing, fabrics, onChange }) => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const [q, setQ] = useState('');
  if (fabrics.length === 0) return <div className="spanel__body"><Empty text={t('mat.noFabrics')} addTo="fabrics" /></div>;
  const price = (f: CatalogItem) => pricing?.overrides[f.id]?.price ?? f.price;
  const shown = fabrics.filter(f => matches(q, f.title));
  return (
    <div className="spanel__body">
      {fabrics.length > SEARCH_FROM && <Search value={q} onChange={setQ} />}
      {shown.length === 0 && <Empty text={t('proj.noResults')} />}
      {shown.map(f => {
        const on = room.fabricId === f.id;
        return (
          <button key={f.id} className={`spanel__row spanel__pick${on ? ' spanel__row--picked' : ''}`}
            onClick={() => onChange(on ? { fabricId: null, fabric: null } : { fabricId: f.id, fabric: { ...f } })}>
            <span className="spanel__swatch" style={{ background: f.color }} />
            <span className="spanel__grow">
              {f.title}
              <small>{money.price(u.perArea(price(f)))}/{u.areaU}{room.areaSqm > 0 && ` · ${money.fmt(price(f) * room.areaSqm)}`}</small>
            </span>
            {on && <IonIcon icon={checkmarkOutline} className="spanel__check" />}
          </button>
        );
      })}
    </div>
  );
};
