import React, { useEffect, useState } from 'react';
import { useMoney } from '../lib/money';
import { EstimateItem, EstimateSide, ItemPrices, changedFor, hasCorners, resetSide } from '../lib/pricing';
import { KIND_CATALOG_KEY, itemTitle, unitLabel } from '../lib/estimateFormat';
import { decimalComma, parseDecimal } from '../lib/format';
import { useT } from '../lib/i18n';
import ActionButton from './ActionButton';
import { NumInput } from './NumPad';
import { cleanPriceTyping } from '../lib/priceInput';
import { unitFactor } from '../lib/units';
import BottomSheet from './BottomSheet';
import './PriceEditSheet.css';

interface Props {
  /** the item to edit; null keeps the sheet closed */
  item: EstimateItem | null;
  roomsCount: number;
  /** client: only what the client pays; worker: only the crew rate — the other side is kept */
  side: EstimateSide;
  onClose: () => void;
  /** reset = the side went back to the price list (or to each use's own prices) */
  onSave: (prices: ItemPrices, reset?: boolean) => void;
}

type Draft = Record<keyof ItemPrices, string>;

// Prices per metre (m²) are typed per foot (ft²) by a master in feet: `per` is how many shown units a metre is.
const round2 = (v: number) => Math.round(v * 100) / 100;
const toDraft = (p: ItemPrices, per: number): Draft => ({
  price: decimalComma(round2(p.price / per)), priceCorner: decimalComma(p.priceCorner),
  priceInstall: decimalComma(round2(p.priceInstall / per)), priceInstallCorner: decimalComma(p.priceInstallCorner),
});
const perOf = (key: keyof ItemPrices, per: number) => (key === 'price' || key === 'priceInstall' ? per : 1);

const num = (s: string) => {
  const v = parseDecimal(s);
  return Number.isFinite(v) && v >= 0 ? v : 0;
};

/** Bottom sheet that sets one item's price for the whole project */
const PriceEditSheet: React.FC<Props> = ({ item, roomsCount, side, onClose, onSave }) => {
  const { t } = useT();
  const money = useMoney();
  const [draft, setDraft] = useState<Draft | null>(null);
  const per = item ? unitFactor(item.unit) : 1;

  useEffect(() => {
    if (!item) return;
    setDraft(toDraft(item.prices, unitFactor(item.unit)));
  }, [item]);

  /** the stored price for a field: untouched keeps it exact, typed ones go back per metre */
  const valueOf = (key: keyof ItemPrices) =>
    !item || !draft ? 0 : draft[key] === toDraft(item.prices, per)[key] ? item.prices[key] : num(draft[key]) * perOf(key, per);

  const corners = item ? hasCorners(item) : false;
  const u = item ? unitLabel(item.unit, t) : '';

  const field = (key: keyof ItemPrices, label: string) => {
    if (!item || !draft) return null;
    const changed = Math.abs(valueOf(key) - item.base[key]) > 0.005 * perOf(key, per);
    return (
      <label className="price-sheet__field">
        <span className="price-sheet__label">
          {label}
          <small>{t('pe.default', { v: money.price(item.base[key] / perOf(key, per)) })}</small>
        </span>
        {/* our number pad, as for sizes: the first key replaces the price */}
        <NumInput
          className={`price-sheet__input${changed ? ' price-sheet__input--changed' : ''}`}
          decimal
          label={label}
          aria-label={label}
          value={draft[key]}
          onChange={v => setDraft({ ...draft, [key]: cleanPriceTyping(v) })}
        />
      </label>
    );
  };

  const save = () => {
    if (!draft) return;
    if (!item) return;
    onSave(side === 'client'
      ? { ...item.prices, price: valueOf('price'), priceCorner: valueOf('priceCorner') }
      : { ...item.prices, priceInstall: valueOf('priceInstall'), priceInstallCorner: valueOf('priceInstallCorner') });
  };

  return (
    <BottomSheet
      isOpen={!!item}
      onClose={onClose}
      className={`price-sheet${side === 'worker' ? ' price-sheet--worker' : ''}`}
    >
      {item && draft && (
        <div className="sheet__content price-sheet__content numpad-reserve">
          <div className="sheet__title">{itemTitle(item, t)}</div>
          <div className="sheet__sub">
            {t(KIND_CATALOG_KEY[item.kind])} · {t('pe.rooms', { n: roomsCount })}
          </div>

          {side === 'client' ? (
            <>
              <div className="price-sheet__group">{t('pe.client')}</div>
              {field('price', t('pe.price', { u, cur: money.sym }))}
              {corners && field('priceCorner', t('pe.priceCorner', { cur: money.sym }))}
            </>
          ) : (
            <>
              <div className="price-sheet__group price-sheet__group--worker">{t('pe.worker')}</div>
              {field('priceInstall', t('pe.install', { u, cur: money.sym }))}
              {corners && field('priceInstallCorner', t('pe.installCorner', { cur: money.sym }))}
            </>
          )}

          <div className="price-sheet__note">{t('pe.scope')}</div>

          <div className="price-sheet__footer">
            <button className="price-sheet__btn" onClick={() => onSave(resetSide(item, side), true)} disabled={!changedFor(item, side)}>
              {t('pe.reset')}
            </button>
            <ActionButton expand={false} solid onClick={save} className="price-sheet__save">
              {t('common.save')}
            </ActionButton>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};

export default PriceEditSheet;
