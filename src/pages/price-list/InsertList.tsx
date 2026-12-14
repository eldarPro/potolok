import React from 'react';
import { removeOutline } from 'ionicons/icons';
import { loadInserts, deleteInsert } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import PriceCatalogPage from './PriceCatalogPage';

const InsertList: React.FC = () => {
  const { t } = useT();
  return (
    <PriceCatalogPage
      title={t('sec.inserts')}
      basePath="/price-list/inserts"
      empty={{ icon: removeOutline, bg: '#ECEFF1', color: '#455A64', subtitle: t('if.subtitle') }}
      load={loadInserts}
      remove={deleteInsert}
      card={item => ({
        swatch: <div className="price-item-card__dot" style={{ background: item.color }} />,
        tags: item.isDefault && <span className="price-item-card__badge">{t('cf.default')}</span>,
        client: [{ value: item.price, unit: '{u}', dim: 'm' }],
        worker: [{ value: item.priceInstall, unit: '{u}', dim: 'm' }],
      })}
    />
  );
};

export default InsertList;
