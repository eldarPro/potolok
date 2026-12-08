import AdaptivePage from '../../components/AdaptivePage';
import React, { useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonButtons, IonBackButton, IonIcon, IonFab, IonFabButton,
  useIonViewWillEnter, useIonRouter,
} from '@ionic/react';
import { addOutline, chevronBackOutline } from 'ionicons/icons';
import ActionButton from '../../components/ActionButton';
import { useT } from '../../lib/i18n';
import { useConfirm } from '../../components/Dialogs';
import PriceItemCard, { PriceItemCardProps } from './PriceItemCard';
import './ItemCard.css';

interface CatalogEntry { id: string; title: string; description: string }

/** What a card shows besides the title, description and its menu */
export type CardView = Omit<PriceItemCardProps, 'title' | 'description' | 'onEdit' | 'onDelete'>;

interface Props<T extends CatalogEntry> {
  title: string;
  /** e.g. '/price-list/niches' — `/new` and `/:id/edit` hang off it */
  basePath: string;
  empty: { icon: string; bg: string; color: string; subtitle: string };
  load: () => T[];
  remove: (id: string) => void;
  card: (item: T) => CardView;
  /** Splits the list into labelled sections; empty sections are skipped */
  groups?: (items: T[]) => { label: string; items: T[] }[];
}

// One screen for every price-list category: header, empty state, cards, add button
function PriceCatalogPage<T extends CatalogEntry>({ title, basePath, empty, load, remove, card, groups }: Props<T>) {
  const { t } = useT();
  const router = useIonRouter();
  const confirm = useConfirm();
  const [items, setItems] = useState<T[]>([]);

  const reload = () => setItems(load());
  useIonViewWillEnter(reload);

  const askDelete = async (item: T) => {
    const ok = await confirm({
      title: t('pl.deleteTitle'),
      message: <><b>«{item.title}»</b><br />{t('pl.deleteMsg')}</>,
      confirmText: t('common.delete'),
    });
    if (!ok) return;
    remove(item.id);
    reload();
  };

  const addNew = () => router.push(`${basePath}/new`);

  const renderItem = (item: T) => (
    <PriceItemCard
      key={item.id}
      title={item.title}
      description={item.description}
      onEdit={() => router.push(`${basePath}/${item.id}/edit`)}
      onDelete={() => askDelete(item)}
      {...card(item)}
    />
  );

  return (
    <AdaptivePage layout="catalog">
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref="/tabs/prices" />
          </IonButtons>
          <IonTitle>{title}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="price-items-content">
        {items.length > 0 && <div className="blue-hero" />}
        {items.length === 0 ? (
          <div className="price-items-empty">
            <div className="empty-state">
              <div className="empty-state__icon-wrap" style={{ background: empty.bg }}>
                <IonIcon icon={empty.icon} style={{ color: empty.color }} />
              </div>
              <p className="empty-state__title">{t('pl.noItems')}</p>
              <p className="empty-state__subtitle">{empty.subtitle}</p>
              <ActionButton solid onClick={addNew}>{t('common.add')}</ActionButton>
            </div>
          </div>
        ) : (
          <div className="price-items-list blue-hero-overlap">
            {groups
              ? groups(items).filter(g => g.items.length > 0).map(g => (
                <React.Fragment key={g.label}>
                  <p className="price-items-section-label">{g.label}</p>
                  {g.items.map(renderItem)}
                </React.Fragment>
              ))
              : items.map(renderItem)}
          </div>
        )}

        <IonFab vertical="bottom" horizontal="end" slot="fixed">
          <IonFabButton onClick={addNew}>
            <IonIcon icon={addOutline} />
          </IonFabButton>
        </IonFab>
      </IonContent>
    </AdaptivePage>
  );
}

export default PriceCatalogPage;
