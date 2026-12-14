import React from 'react';
import { layersOutline, reorderThreeOutline } from 'ionicons/icons';
import { loadFabrics, deleteFabric, loadProfiles, deleteProfile } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import PriceCatalogPage from './PriceCatalogPage';

interface Props {
  category: 'fabrics' | 'profiles';
}

const CATALOG_META = {
  fabrics: {
    icon: layersOutline, bg: '#E3F2FD', iconColor: '#1E88E5', titleKey: 'sec.fabric', subtitleKey: 'cf.subtitleFabric',
    load: loadFabrics, remove: deleteFabric,
    // a fabric is priced per m², a profile per metre of wall (see pricing.ts)
    perUnit: 'unit.sqm',
    dim: 'm2',
  },
  profiles: {
    icon: reorderThreeOutline, bg: '#F3E5F5', iconColor: '#8E24AA', titleKey: 'sec.profile', subtitleKey: 'cf.subtitleProfile',
    load: loadProfiles, remove: deleteProfile,
    perUnit: 'unit.m',
    dim: 'm',
  },
} as const;

const CatalogList: React.FC<Props> = ({ category }) => {
  const { t } = useT();
  const meta = CATALOG_META[category];
  return (
    <PriceCatalogPage
      title={t(meta.titleKey)}
      basePath={`/price-list/${category}`}
      empty={{ icon: meta.icon, bg: meta.bg, color: meta.iconColor, subtitle: t(meta.subtitleKey) }}
      load={meta.load}
      remove={meta.remove}
      card={item => ({
        swatch: <div className="price-item-card__dot" style={{ background: item.color }} />,
        tags: item.isDefault && <span className="price-item-card__badge">{t('cf.default')}</span>,
        client: [
          { value: item.price, unit: '{u}', dim: meta.dim },
          { value: item.priceCorner, unit: t('unit.corner') },
        ],
        worker: [
          { value: item.priceInstall, unit: '{u}', dim: meta.dim },
          { value: item.priceInstallCorner, unit: t('unit.corner') },
        ],
      })}
    />
  );
};

export default CatalogList;
