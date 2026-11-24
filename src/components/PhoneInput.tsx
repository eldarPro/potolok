import React, { useMemo, useRef, useState } from 'react';
import { IonIcon, IonModal, IonSearchbar } from '@ionic/react';
import { caretDownOutline, checkmarkOutline } from 'ionicons/icons';
import { useT } from '../lib/i18n';
import { COUNTRIES } from '../lib/countries';
import { Country, applyMask, countryName, phoneFieldInput, placeholder } from '../lib/phone';
import Flag from './Flag';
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
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // the master's own country first, the rest by name in the app language
  const list = useMemo(() => {
    const named = COUNTRIES.map(c => ({ c, name: countryName(c.iso, lang) }));
    named.sort((a, b) => a.name.localeCompare(b.name, lang));
    const own = named.findIndex(x => x.c.iso === country.iso);
    if (own > 0) named.unshift(...named.splice(own, 1));
    return named;
  }, [lang, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim().toLowerCase().replace(/^\+/, '');
  const shown = q
    ? list.filter(({ c, name }) => name.toLowerCase().includes(q) || c.code.startsWith(q) || c.iso.toLowerCase() === q)
    : list;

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

      <IonModal
        isOpen={open}
        onDidDismiss={() => { setOpen(false); setQuery(''); }}
        breakpoints={[0, 1]}
        initialBreakpoint={1}
        className="phone-countries"
      >
        <div className="phone-countries__head">
          <div className="phone-countries__title">{t('phone.country')}</div>
          <IonSearchbar
            value={query}
            onIonInput={e => setQuery(e.detail.value ?? '')}
            placeholder={t('phone.search')}
            debounce={0}
            className="phone-countries__search"
          />
        </div>
        <div className="phone-countries__list">
          {shown.map(({ c, name }) => (
            <button key={c.iso} className={`phone-countries__item${c.iso === country.iso ? ' on' : ''}`} onClick={() => pick(c)}>
              <Flag iso={c.iso} size={26} />
              <span className="phone-countries__name">{name}</span>
              <span className="phone-countries__code">+{c.code}</span>
              {c.iso === country.iso && <IonIcon icon={checkmarkOutline} />}
            </button>
          ))}
          {!shown.length && <div className="phone-countries__empty">{t('proj.noResults')}</div>}
        </div>
      </IonModal>
    </>
  );
};

export default PhoneInput;
