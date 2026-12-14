import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonIcon } from '@ionic/react';
import { trashOutline } from 'ionicons/icons';
import { LightingCatalogItem, RoomLightingElement } from '../../types';
import { useT } from '../../lib/i18n';
import { LightIcon } from '../LightMarks';
import { useConfirm } from '../Dialogs';
import { SectionProps, AddChoice } from './model';
import { Empty, AddRow, ItemRow } from './parts';

// ═══ Lighting and niches: what's in the room, then «+ Add …» opening the price list ═══
export const LightingBody: React.FC<SectionProps> = ({ room, lightings, pricing, onChange, onPlaceLighting, focus, onFocus }) => {
  const activeGroup = focus?.kind === 'lightGroup' ? focus.id : null;
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const confirm = useConfirm();
  if (lightings.length === 0) return <div className="spanel__body"><Empty text={t('mat.noLightCatalog')} sub={t('mat.noLightCatalogSub')} addTo="lightings" /></div>;
  const els = room.lighting ?? [];
  const groups = lightings
    .map(l => ({ item: l, els: els.filter(e => e.catalogItemId === l.id) }))
    .filter(g => g.els.length > 0);
  // lights whose price-list item is gone still show
  for (const e of els) if (!lightings.some(l => l.id === e.catalogItemId)) {
    const g = groups.find(x => x.item.id === e.catalogItemId);
    if (g) g.els.push(e); else groups.push({ item: e.catalogItem, els: [e] });
  }
  const price = (l: LightingCatalogItem) => pricing?.overrides[l.id]?.price ?? l.price;
  const qty = (g: { item: LightingCatalogItem; els: RoomLightingElement[] }) => g.item.placement === 'path'
    ? g.els.reduce((s, e) => s + (e.kind === 'path' ? e.lengthM : 0), 0) : g.els.length;
  const amount = (g: { item: LightingCatalogItem; els: RoomLightingElement[] }) => g.item.placement === 'path'
    ? u.qty(qty(g)) : `${qty(g)} ${t('unit.pcs')}`;
  const choices: AddChoice[] = lightings.map(l => ({
    id: l.id, sym: <LightIcon type={l.type} color={l.color} size={20} />, title: l.title,
    price: l.placement === 'path' ? `${money.price(u.perLen(price(l)))}/${u.lenU}` : `${money.price(price(l))}/${t('unit.pcs')}`,
    onPick: () => onPlaceLighting(l),
  }));

  return (
    <div className="spanel__body">
      {groups.length === 0 && <div className="spanel__empty"><b>{t('sp.noLights')}</b><span>{t('qa.pickToPlace')}</span></div>}
      {groups.map(g => (
        // the group lit on the drawing, with its set-out numbers; again — off
        <ItemRow key={g.item.id} sym={<LightIcon type={g.item.type} color={g.item.color} size={18} />}
          title={g.item.title} sub={amount(g)} sum={qty(g) * price(g.item)} on={activeGroup === g.item.id}
          onTap={() => onFocus(activeGroup === g.item.id ? null : { kind: 'lightGroup', id: g.item.id })}>
          <button className="spanel__iconbtn spanel__iconbtn--danger" aria-label={t('common.delete')}
            onClick={async () => {
              if (await confirm({ title: t('sp.removeTitle'), message: `«${g.item.title}», ${amount(g)}`, confirmText: t('common.delete'), dark: true }))
                onChange({ lighting: els.filter(e => !g.els.includes(e)) });
            }}>
            <IonIcon icon={trashOutline} />
          </button>
        </ItemRow>
      ))}
      <AddRow label={t('sp.addLight')} choices={choices} />
    </div>
  );
};
