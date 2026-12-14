import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonIcon } from '@ionic/react';
import { ellipsisVertical, createOutline, trashOutline } from 'ionicons/icons';
import { useMenu } from '../../components/Dialogs';
import { useT } from '../../lib/i18n';

export interface PriceLine {
  value: number;
  unit?: string;
  /** a price per metre (m²): shown per foot (ft²) to a master in feet, `unit` with {u} for the unit */
  dim?: 'm' | 'm2';
}

export interface PriceItemCardProps {
  title: string;
  swatch?: React.ReactNode;
  tags?: React.ReactNode;
  client: PriceLine[];
  worker: PriceLine[];
  description?: string;
  onEdit: () => void;
  onDelete: () => void;
}

const PriceColumn: React.FC<{ kind: 'client' | 'worker'; label: string; lines: PriceLine[] }> = ({ kind, label, lines }) => {
  const money = useMoney();
  const u = useUnits();
  const shown = (l: PriceLine) => (l.dim === 'm' ? u.perLen(l.value) : l.dim === 'm2' ? u.perArea(l.value) : l.value);
  const unitOf = (l: PriceLine) => l.dim && l.unit ? l.unit.replace('{u}', l.dim === 'm' ? u.lenU : u.areaU) : l.unit;
  return (
  <div className={`price-item-card__col price-item-card__col--${kind}`}>
    <span className="price-item-card__col-label">{label}</span>
    {lines.map((l, i) => (
      <div className="price-item-card__line-row" key={i}>
        <span className="price-item-card__price-val">{money.price(shown(l))}</span>
        {l.unit && <span className="price-item-card__price-unit">{unitOf(l)}</span>}
      </div>
    ))}
  </div>
  );
};

const PriceItemCard: React.FC<PriceItemCardProps> = ({ title, swatch, tags, client, worker, description, onEdit, onDelete }) => {
  const { t } = useT();
  const menu = useMenu();

  const openMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    menu({
      title,
      items: [
        { icon: createOutline, label: t('common.edit'), onClick: onEdit },
        { icon: trashOutline, label: t('common.delete'), danger: true, onClick: onDelete },
      ],
    });
  };

  return (
    <div className="price-item-card" onClick={onEdit}>
      <div className="price-item-card__header">
        {swatch}
        <span className="price-item-card__title">{title}</span>
        {tags}
        <button className="price-item-card__menu-btn" onClick={openMenu}>
          <IonIcon icon={ellipsisVertical} />
        </button>
      </div>
      <div className="price-item-card__cols">
        <PriceColumn kind="client" label={t('pe.client')} lines={client} />
        <PriceColumn kind="worker" label={t('pe.worker')} lines={worker} />
      </div>
      {description ? <p className="price-item-card__desc">{description}</p> : null}
    </div>
  );
};

export default PriceItemCard;
