import React, { useEffect, useState } from 'react';
import { EstimateItem, EstimateSide, ItemPrices, changedFor, hasCorners, resetSide } from '../lib/pricing';
import { KIND_CATALOG_KEY, itemTitle, unitLabel } from '../lib/estimateFormat';
import { decimalComma, fmtRub, parseDecimal } from '../lib/format';
import { useT } from '../lib/i18n';
import ActionButton from './ActionButton';
import { NumInput } from './NumPad';
import { cleanPriceTyping } from '../lib/priceInput';
import BottomSheet from './BottomSheet';
import './PriceEditSheet.css';

interface Props {
  /** the item to edit; null keeps the sheet closed */
  item: EstimateItem | null;
  roomsCount: number;
  /** client: only what the client pays; worker: only the crew rate — the other side is kept */
  side: EstimateSide;
  onClose: () => void;
  onSave: (prices: ItemPrices) => void;
}

type Draft = Record<keyof ItemPrices, string>;

const toDraft = (p: ItemPrices): Draft => ({
  price: decimalComma(p.price), priceCorner: decimalComma(p.priceCorner),
  priceInstall: decimalComma(p.priceInstall), priceInstallCorner: decimalComma(p.priceInstallCorner),
});

const num = (s: string) => {
  const v = parseDecimal(s);
  return Number.isFinite(v) && v >= 0 ? v : 0;
};

/** Bottom sheet that sets one item's price for the whole project */
const PriceEditSheet: React.FC<Props> = ({ item, roomsCount, side, onClose, onSave }) => {
  const { t } = useT();
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    if (!item) return;
    setDraft(toDraft(item.prices));
  }, [item]);

  const corners = item ? hasCorners(item) : false;
  const u = item ? unitLabel(item.unit, t) : '';

  const field = (key: keyof ItemPrices, label: string) => {
    if (!item || !draft) return null;
    const changed = num(draft[key]) !== item.base[key];
    return (
      <label className="price-sheet__field">
        <span className="price-sheet__label">
          {label}
          <small>{t('pe.default', { v: fmtRub(item.base[key]) })}</small>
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
      ? { ...item.prices, price: num(draft.price), priceCorner: num(draft.priceCorner) }
      : { ...item.prices, priceInstall: num(draft.priceInstall), priceInstallCorner: num(draft.priceInstallCorner) });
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
              {field('price', t('pe.price', { u }))}
              {corners && field('priceCorner', t('pe.priceCorner'))}
            </>
          ) : (
            <>
              <div className="price-sheet__group price-sheet__group--worker">{t('pe.worker')}</div>
              {field('priceInstall', t('pe.install', { u }))}
              {corners && field('priceInstallCorner', t('pe.installCorner'))}
            </>
          )}

          <div className="price-sheet__note">{t('pe.scope')}</div>

          <div className="price-sheet__footer">
            <button className="price-sheet__btn" onClick={() => onSave(resetSide(item, side))} disabled={!changedFor(item, side)}>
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
