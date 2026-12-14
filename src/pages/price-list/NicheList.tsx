import React from 'react';
import { albumsOutline } from 'ionicons/icons';
import { NicheItem } from '../../types';
import { loadNiches, deleteNiche } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import PriceCatalogPage from './PriceCatalogPage';
import { PriceLine } from './PriceItemCard';

const NicheList: React.FC = () => {
  const { t } = useT();

  // End cap, corner, curve and cornice prices — only those the niche has
  const extras = (item: NicheItem, side: 'client' | 'worker'): PriceLine[] => {
    if (item.unit !== 'perimeter') return [];
    const w = side === 'worker';
    const lines: PriceLine[] = [
      { value: (w ? item.priceInstallCap : item.priceCap) ?? 0, unit: t('nc.capUnit') },
      { value: (w ? item.priceInstallCorner : item.priceCorner) ?? 0, unit: t('unit.corner') },
      { value: (w ? item.priceInstallCurve : item.priceCurve) ?? 0, unit: t('nc.curveUnit'), dim: 'm' },
      ...(item.type === 'cornice' ? [{ value: (w ? item.priceInstallCornice : item.priceCornice) ?? 0, unit: t('nc.corniceUnit'), dim: 'm' as const }] : []),
    ];
    return lines.filter(l => l.value > 0);
  };

  return (
    <PriceCatalogPage
      title={t('sec.niches')}
      basePath="/price-list/niches"
      empty={{ icon: albumsOutline, bg: '#E0F7FA', color: '#00838F', subtitle: t('nf.subtitle') }}
      load={loadNiches}
      remove={deleteNiche}
      card={item => {
        const unitLabel = item.unit === 'pcs' ? t('unit.pcs') : '{u}';
        const dim = item.unit === 'pcs' ? undefined : 'm' as const;
        return {
          tags: <>
            <span className="price-item-card__chip">{t(item.unit === 'pcs' ? 'nf.unitPcs' : 'nf.unitPerimeter')}</span>
            {item.unit === 'perimeter' && item.type && (
              <span className="price-item-card__chip">{t(item.type === 'curtain' ? 'nc.typeCurtain' : 'nc.typeCornice')}</span>
            )}
          </>,
          client: [{ value: item.price, unit: unitLabel, dim }, ...extras(item, 'client')],
          worker: [{ value: item.priceInstall, unit: unitLabel, dim }, ...extras(item, 'worker')],
        };
      }}
    />
  );
};

export default NicheList;
