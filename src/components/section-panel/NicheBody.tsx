import React from 'react';
import { useUnits } from '../../lib/useUnits';
import { useMoney } from '../../lib/money';
import { IonIcon } from '@ionic/react';
import { trashOutline } from 'ionicons/icons';
import { NicheItem, RoomNicheCount } from '../../types';
import { nicheCost } from '../../lib/pricing';
import { uuid } from '../../lib/uuid';
import { useT } from '../../lib/i18n';
import { useConfirm } from '../Dialogs';
import { SectionProps, AddChoice } from './model';
import { Empty, AddRow, ItemRow } from './parts';

const NICHE_COLOR = '#00ACC1';

const nicheSym = (n: NicheItem) => n.unit === 'pcs' ? '▯' : n.type === 'cornice' ? '▤' : '▭';

// Niches along a wall are placed on the drawing; pieces (caps, plugs) are counted in their row
export const NicheBody: React.FC<SectionProps> = ({ room, pricing, niches, onChange, onPlaceNiche, onPickElement }) => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const confirm = useConfirm();
  if (niches.length === 0) return <div className="spanel__body"><Empty text={t('mat.noNicheCatalog')} sub={t('mat.noNicheCatalogSub')} addTo="niches" /></div>;
  const list = room.selectedNiches ?? [];
  const price = (n: NicheItem) => pricing?.overrides[n.id]?.price ?? n.price;

  const setQty = (n: NicheItem, qty: number) => {
    const existing = list.find((e): e is RoomNicheCount => e.kind === 'count' && e.nicheId === n.id);
    onChange({
      selectedNiches: qty <= 0 ? list.filter(e => e !== existing)
        : existing ? list.map(e => e === existing ? { ...existing, quantity: qty } : e)
        : [...list, { id: uuid(), kind: 'count', nicheId: n.id, niche: { ...n }, quantity: qty }],
    });
  };
  const countOf = (n: NicheItem) => list.find((e): e is RoomNicheCount => e.kind === 'count' && e.nicheId === n.id)?.quantity ?? 0;
  const choices: AddChoice[] = niches.map(n => ({
    id: n.id, sym: <span style={{ color: NICHE_COLOR }}>{nicheSym(n)}</span>, title: n.title,
    price: n.unit === 'pcs' ? `${money.price(price(n))}/${t('unit.pcs')}` : `${money.price(u.perLen(price(n)))}/${u.lenU}`,
    // a niche along a wall needs walls to stand on; pieces don't
    disabled: n.unit !== 'pcs' && room.areaSqm === 0,
    onPick: () => n.unit === 'pcs' ? setQty(n, countOf(n) + 1) : onPlaceNiche(n),
  }));

  return (
    <div className="spanel__body">
      {list.length === 0 && <div className="spanel__empty"><b>{t('sp.noNiches')}</b><span>{room.areaSqm > 0 ? t('qa.pickToPlace') : t('mat.drawFirst')}</span></div>}
      {list.map(n => {
        const sym = <span style={{ color: NICHE_COLOR }}>{nicheSym(n.niche)}</span>;
        if (n.kind === 'count') return (
          <ItemRow key={n.id} sym={sym} title={n.niche.title} sub={`${money.price(price(n.niche))}/${t('unit.pcs')}`}
            sum={n.quantity * price(n.niche)}>
            <span className="spanel__stepper">
              <button onClick={() => setQty(n.niche, n.quantity - 1)}>−</button>
              <b>{n.quantity}</b>
              <button onClick={() => setQty(n.niche, n.quantity + 1)}>+</button>
            </span>
          </ItemRow>
        );
        const cost = nicheCost(room, n, pricing);
        const len = cost.parts.find(p => p.part === 'length')?.qty ?? 0;
        return (
          <ItemRow key={n.id} sym={sym} title={n.niche.title} sub={u.qty(len)}
            sum={cost.total} onTap={() => onPickElement({ kind: 'niche', id: n.id })}>
            <button className="spanel__iconbtn spanel__iconbtn--danger" aria-label={t('common.delete')}
              onClick={async () => {
                if (await confirm({ title: t('sp.removeTitle'), message: `«${n.niche.title}», ${u.qty(len)}`, confirmText: t('common.delete'), dark: true }))
                  onChange({ selectedNiches: list.filter(e => e !== n) });
              }}>
              <IonIcon icon={trashOutline} />
            </button>
          </ItemRow>
        );
      })}
      <AddRow label={t('mat.addNiche')} choices={choices} />
    </div>
  );
};
