import React, { useEffect, useRef, useState } from 'react';
import { IonInput } from '@ionic/react';
import { cleanPriceTyping, parsePrice, priceText } from '../lib/priceInput';

/**
 * A price in a form row: empty instead of «0», spaces and a decimal comma allowed.
 * Keeps its own text while the master types («12,» is not a number yet).
 */
const PriceInput: React.FC<{ value: number | undefined; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const [text, setText] = useState(priceText(value));
  const focused = useRef(false);
  // a value set from outside (loading the item) replaces the text unless the master is typing
  useEffect(() => { if (!focused.current) setText(priceText(value)); }, [value]);
  return (
    <IonInput
      inputmode="decimal"
      placeholder="0"
      value={text}
      onIonFocus={() => { focused.current = true; }}
      onIonBlur={() => { focused.current = false; setText(priceText(value)); }}
      onIonInput={e => {
        const s = cleanPriceTyping(e.detail.value ?? '');
        setText(s);
        onChange(parsePrice(s));
      }}
    />
  );
};

export default PriceInput;
