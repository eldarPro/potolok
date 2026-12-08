import React from 'react';
import { briefcaseOutline } from 'ionicons/icons';
import { loadServices, deleteService } from '../../lib/storage';
import { useT } from '../../lib/i18n';
import PriceCatalogPage from './PriceCatalogPage';

const ServiceList: React.FC = () => {
  const { t } = useT();
  return (
    <PriceCatalogPage
      title={t('sec.services')}
      basePath="/price-list/services"
      empty={{ icon: briefcaseOutline, bg: '#FCE4EC', color: '#C62828', subtitle: t('sf.subtitle') }}
      load={loadServices}
      remove={deleteService}
      card={item => ({
        client: [{ value: item.price }],
        worker: [{ value: item.priceInstall }],
      })}
    />
  );
};

export default ServiceList;
