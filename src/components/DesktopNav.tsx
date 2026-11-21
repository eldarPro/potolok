import { IonIcon } from '@ionic/react';
import { folderOutline, sparklesOutline, pricetagOutline, personOutline } from 'ionicons/icons';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../lib/i18n';
import './DesktopNav.css';

export default function DesktopNav() {
  const { t } = useT();
  const { pathname } = useLocation();
  const active = pathname.startsWith('/price-list/') ? 'prices'
    : pathname.startsWith('/fitting/') ? 'fittings'
    : pathname.startsWith('/tabs/cabinet') ? 'cabinet' : 'projects';
  const items = [
    ['projects', folderOutline], ['fittings', sparklesOutline],
    ['prices', pricetagOutline], ['cabinet', personOutline],
  ];
  return <nav className="desktop-nav">
    {items.map(([tab, icon]) => <Link key={tab} to={`/tabs/${tab}`} aria-current={tab === active ? 'page' : undefined} className={tab === active ? 'desktop-nav__active' : undefined}>
      <IonIcon icon={icon} />
      <span>{t(`tab.${tab}`)}</span>
    </Link>)}
  </nav>;
}
