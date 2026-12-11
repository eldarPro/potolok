import React, { useEffect, useRef, useState } from 'react';
import { NumInput } from './NumPad';
import { cleanPriceTyping, parsePrice, priceText } from '../lib/priceInput';
import './PriceInput.css';

/**
 * A price in a form row, typed on our number pad: empty instead of «0», a decimal comma allowed.
 * Keeps its own text while the master types («12,» is not a number yet).
 */
const PriceInput: React.FC<{ value: number | undefined; onChange: (v: number) => void; label?: string }> = ({ value, onChange, label }) => {
  const [text, setText] = useState(priceText(value));
  const typing = useRef(false);
  // a value set from outside (loading the item) replaces the text unless the master is typing
  useEffect(() => { if (!typing.current) setText(priceText(value)); }, [value]);
  return (
    <NumInput
      className="price-input"
      decimal
      placeholder="0"
      label={label}
      aria-label={label}
      value={text}
      onFocus={() => { typing.current = true; }}
      onBlur={() => { typing.current = false; setText(priceText(value)); }}
      onChange={v => {
        const s = cleanPriceTyping(v);
        setText(s);
        onChange(parsePrice(s));
      }}
    />
  );
};

export default PriceInput;
