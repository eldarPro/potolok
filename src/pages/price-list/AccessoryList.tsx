import React from 'react';
import { buildOutline } from 'ionicons/icons';
import { loadAccessories, deleteAccessory } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import PriceCatalogPage from './PriceCatalogPage';

const AccessoryList: React.FC = () => {
  const { t } = useT();
  return (
    <PriceCatalogPage
      title={t('sec.accessories')}
      basePath="/price-list/accessories"
      empty={{ icon: buildOutline, bg: '#E8F5E9', color: '#2E7D32', subtitle: t('af.subtitle') }}
      load={loadAccessories}
      remove={deleteAccessory}
      card={item => ({
        client: [{ value: item.price, unit: item.unit }],
        worker: [{ value: item.priceInstall, unit: item.unit }],
      })}
    />
  );
};

export default AccessoryList;
