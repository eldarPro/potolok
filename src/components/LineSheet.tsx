import React, { useEffect, useRef, useState } from 'react';
import { useMoney } from '../lib/money';
import { EstimateAdjustment } from '../types';
import { cleanPriceTyping, parsePrice } from '../lib/priceInput';
import { useT } from '../lib/i18n';
import { NumInput } from './NumPad';
import ActionButton from './ActionButton';
import BottomSheet from './BottomSheet';
import './LineSheet.css';

interface Props {
  /** null — closed; 'new' — a new line; a line — edit it */
  line: EstimateAdjustment | 'new' | null;
  /** the crew's work order (extra pay / deduction) or the client's estimate (extra / discount) */
  worker: boolean;
  onClose: () => void;
  onSave: (title: string, amount: number) => void;
  onDelete: () => void;
}

/**
 * An own line of the estimate or the work order: a name, whether it adds or takes off,
 * and the sum on our number pad (it has no minus key, so the sign is the switch above it).
 */
const LineSheet: React.FC<Props> = ({ line, worker, onClose, onSave, onDelete }) => {
  const { t } = useT();
  const money = useMoney();
  const [title, setTitle] = useState('');
  const [minus, setMinus] = useState(false);
  const [amount, setAmount] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!line) return;
    const l = line === 'new' ? null : line;
    setTitle(l?.title ?? '');
    setMinus(!!l && l.amount < 0);
    setAmount(l ? cleanPriceTyping(String(Math.abs(l.amount))) : '');
  }, [line]);

  const value = parsePrice(amount);
  const ok = title.trim().length > 0 && value > 0;
  const save = () => { if (ok) onSave(title.trim(), minus ? -value : value); };

  return (
    <BottomSheet isOpen={!!line} onClose={onClose} className="line-sheet">
      <div className={`sheet__content numpad-reserve${worker ? ' line-sheet--worker' : ''}`}>
        <div className="sheet__title">{t(worker ? 'pp.workerLines' : 'pp.clientLines')}</div>

        <input
          className="line-sheet__title"
          type="text"
          placeholder={t('pp.lineTitle')}
          aria-label={t('pp.lineTitle')}
          value={title}
          onChange={e => setTitle(e.target.value)}
        />

        <div className="line-sheet__seg" role="radiogroup">
          {[false, true].map(m => (
            <button key={String(m)} role="radio" aria-checked={minus === m} className={minus === m ? 'on' : ''} onClick={() => setMinus(m)}>
              {m ? t(worker ? 'pp.signMinusWorker' : 'pp.signMinus') : t('pp.signPlus')}
            </button>
          ))}
        </div>

        <label className={`line-sheet__amount${minus ? ' line-sheet__amount--minus' : ''}`}>
          <span>{minus ? '−' : '+'}</span>
          <NumInput
            inputRef={amountRef}
            decimal
            placeholder="0"
            label={t('pp.lineAmount', { cur: money.sym })}
            aria-label={t('pp.lineAmount', { cur: money.sym })}
            value={amount}
            onChange={v => setAmount(cleanPriceTyping(v))}
            actions={[undefined, { label: t('re.done'), primary: true, onClick: () => amountRef.current?.blur() }]}
            style={{ width: `${Math.max(1, amount.length) + 0.5}ch` }}
          />
          <span>{money.sym}</span>
        </label>
        {value > 0 && (
          <div className="line-sheet__hint">
            {t(minus ? (worker ? 'pp.lineMinusWorker' : 'pp.lineMinus') : (worker ? 'pp.linePlusWorker' : 'pp.linePlus'), { v: money.fmt(value) })}
          </div>
        )}

        <div className="line-sheet__footer">
          {line && line !== 'new' && (
            <button className="line-sheet__delete" onClick={onDelete}>{t('common.delete')}</button>
          )}
          <ActionButton expand={false} solid onClick={save} disabled={!ok} className="line-sheet__save">
            {t('common.save')}
          </ActionButton>
        </div>
      </div>
    </BottomSheet>
  );
};

export default LineSheet;
