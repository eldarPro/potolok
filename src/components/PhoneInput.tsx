import React, { useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { caretDownOutline } from 'ionicons/icons';
import { useT } from '../lib/i18n';
import { Country, applyMask, phoneFieldInput, placeholder } from '../lib/phone';
import Flag from './Flag';
import CountrySheet from './CountrySheet';
import './PhoneInput.css';

interface Props {
  country: Country;
  local: string;
  onChange: (country: Country, local: string) => void;
  invalid?: boolean;
  id?: string;
}

/** Phone field with a country button (flag + code); the country list opens as a bottom sheet with search. */
const PhoneInput: React.FC<Props> = ({ country, local, onChange, invalid, id }) => {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = (c: Country) => {
    onChange(c, '');
    setOpen(false);
    setTimeout(() => inputRef.current?.focus(), 300);
  };

  return (
    <>
      <div className={`phone-input${invalid ? ' phone-input--err' : ''}`}>
        <button type="button" className="phone-input__country" onClick={() => setOpen(true)} aria-label={t('phone.country')}>
          <Flag iso={country.iso} size={22} />
          <span>+{country.code}</span>
          <IonIcon icon={caretDownOutline} />
        </button>
        <input
          ref={inputRef}
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          className="phone-input__field"
          placeholder={placeholder(country)}
          value={applyMask(local, country)}
          onChange={e => {
            const r = phoneFieldInput(country, e.target.value);
            onChange(r.country, r.local);
          }}
        />
      </div>

      <CountrySheet isOpen={open} current={country} onPick={pick} onClose={() => setOpen(false)} />
    </>
  );
};

export default PhoneInput;
