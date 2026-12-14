import React, { useEffect, useRef, useState } from 'react';
import { NumInput } from './NumPad';
import { cleanPriceTyping, parsePrice, priceText } from '../lib/priceInput';
import './PriceInput.css';

/**
 * A price in a form row, typed on our number pad: empty instead of «0», a decimal comma allowed.
 * Keeps its own text while the master types («12,» is not a number yet).
 */
const PriceInput: React.FC<{
  value: number | undefined; onChange: (v: number) => void; label?: string;
  /** shown units per stored unit: a price per metre typed per foot is divided by 3.28…, saved multiplied back */
  per?: number;
}> = ({ value, onChange, label, per = 1 }) => {
  const shown = value == null || per === 1 ? value : Math.round((value / per) * 100) / 100;
  const [text, setText] = useState(priceText(shown));
  const typing = useRef(false);
  // a value set from outside (loading the item) replaces the text unless the master is typing
  useEffect(() => { if (!typing.current) setText(priceText(shown)); }, [shown]);
  return (
    <NumInput
      className="price-input"
      decimal
      placeholder="0"
      label={label}
      aria-label={label}
      value={text}
      onFocus={() => { typing.current = true; }}
      onBlur={() => { typing.current = false; setText(priceText(shown)); }}
      onChange={v => {
        const s = cleanPriceTyping(v);
        setText(s);
        onChange(parsePrice(s) * per);
      }}
    />
  );
};

export default PriceInput;
