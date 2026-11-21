import { IonPage } from '@ionic/react';
import type { PropsWithChildren } from 'react';
import DesktopNav from './DesktopNav';

type Props = PropsWithChildren<{
  layout: 'form' | 'catalog' | 'overview' | 'summary' | 'prices' | 'fittings' | 'workspace';
  className?: string;
  inTabs?: boolean;
}>;

export default function AdaptivePage({ layout, className = '', inTabs = false, children }: Props) {
  // Tabs own their navigation; drawing/photo workspaces use the whole screen.
  const navigation = !inTabs && layout !== 'workspace';
  return <IonPage className={`adaptive-page adaptive-page--${layout}${navigation ? ' adaptive-page--navigation' : ''} ${className}`}>
    {navigation && <DesktopNav />}
    {children}
  </IonPage>;
}
