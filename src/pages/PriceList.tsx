import AdaptivePage from '../components/AdaptivePage';
import React from 'react';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonIcon, useIonViewWillEnter, useIonRouter } from '@ionic/react';
import { layersOutline, reorderThreeOutline, removeOutline, bulbOutline, buildOutline, briefcaseOutline, albumsOutline } from 'ionicons/icons';
import { loadFabrics, loadProfiles, loadInserts, loadLightings, loadServices, loadAccessories, loadNiches } from '../lib/storage';
import { useT } from '../lib/i18n';
import './PriceList.css';

const PriceList: React.FC = () => {
  const { t } = useT();
  const router = useIonRouter();
  const [counts, setCounts] = React.useState<Record<string, number>>({});

  const CATEGORIES = [
    { key: 'fabrics',     labelKey: 'sec.fabric',      icon: layersOutline,       bg: '#E3F2FD', iconColor: '#1E88E5', href: '/price-list/fabrics' },
    { key: 'profiles',    labelKey: 'sec.profile',     icon: reorderThreeOutline, bg: '#F3E5F5', iconColor: '#8E24AA', href: '/price-list/profiles' },
    { key: 'inserts',     labelKey: 'sec.inserts',     icon: removeOutline,       bg: '#ECEFF1', iconColor: '#455A64', href: '/price-list/inserts' },
    { key: 'lightings',   labelKey: 'sec.lighting',    icon: bulbOutline,         bg: '#FFF8E1', iconColor: '#F9A825', href: '/price-list/lightings' },
    { key: 'accessories', labelKey: 'sec.accessories', icon: buildOutline,        bg: '#E8F5E9', iconColor: '#2E7D32', href: '/price-list/accessories' },
    { key: 'niches',      labelKey: 'sec.niches',      icon: albumsOutline,       bg: '#E0F7FA', iconColor: '#00838F', href: '/price-list/niches' },
    { key: 'services',    labelKey: 'sec.services',    icon: briefcaseOutline,    bg: '#FCE4EC', iconColor: '#C62828', href: '/price-list/services' },
  ];

  useIonViewWillEnter(() => {
    setCounts({
      fabrics:     loadFabrics().length,
      profiles:    loadProfiles().length,
      inserts:     loadInserts().length,
      lightings:   loadLightings().length,
      services:    loadServices().length,
      accessories: loadAccessories().length,
      niches:      loadNiches().length,
    });
  });

  return (
    <AdaptivePage inTabs layout="overview" className="price-list-page">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonTitle>{t('tab.prices')}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="price-list-content">
        <div className="blue-hero" />
        <div className="price-list-grid blue-hero-overlap">
          {CATEGORIES.map(cat => (
            <button key={cat.key} className="price-cat-card" onClick={() => router.push(cat.href)}>
              <div className="price-cat-icon-wrap" style={{ background: cat.bg }}>
                <IonIcon icon={cat.icon} style={{ color: cat.iconColor }} />
              </div>
              <div className="price-cat-info">
                <p className="price-cat-name">{t(cat.labelKey)}</p>
                <p className="price-cat-count">{counts[cat.key] ?? 0} {t('pl.positions')}</p>
              </div>
            </button>
          ))}
        </div>
      </IonContent>
    </AdaptivePage>
  );
};

export default PriceList;
