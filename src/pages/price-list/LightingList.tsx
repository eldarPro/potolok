import React from 'react';
import { bulbOutline } from 'ionicons/icons';
import { loadLightings, deleteLighting } from '../../lib/storage';
import { LIGHTING_META, UNIT_LABEL } from '../../lib/lighting';
import { useT } from '../../lib/i18n';
import PriceCatalogPage from './PriceCatalogPage';

// Dark ink on light swatches, white on dark ones
const tileInk = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#374151';
  const n = parseInt(m[1], 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? '#374151' : '#fff';
};

const LightingList: React.FC = () => {
  const { t } = useT();
  return (
    <PriceCatalogPage
      title={t('sec.lighting')}
      basePath="/price-list/lightings"
      empty={{ icon: bulbOutline, bg: '#FFF8E1', color: '#F9A825', subtitle: t('lf.subtitle') }}
      load={loadLightings}
      remove={deleteLighting}
      groups={items => [
        { label: t('lf.point'), items: items.filter(i => i.placement === 'point') },
        { label: t('lf.path'), items: items.filter(i => i.placement === 'path') },
      ]}
      card={item => {
        const dim = item.unit === 'meter' ? 'm' as const : undefined;
        const unitLabel = dim ? '{u}' : t(UNIT_LABEL[item.unit]);
        return {
          swatch: (
            <div className="price-item-card__dot price-item-card__tile" style={{ background: item.color, color: tileInk(item.color) }}>
              {item.placement === 'point'
                ? <span className="price-item-card__symbol">{item.symbol}</span>
                : <span className="price-item-card__line" />}
            </div>
          ),
          tags: <span className="price-item-card__chip">{t(LIGHTING_META[item.type].label)}</span>,
          client: [{ value: item.price, unit: unitLabel, dim }],
          worker: [{ value: item.priceInstall, unit: unitLabel, dim }],
        };
      }}
    />
  );
};

export default LightingList;
