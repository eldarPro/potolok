import React, { useMemo, useState } from 'react';
import { IonIcon, IonSearchbar } from '@ionic/react';
import { checkmarkOutline } from 'ionicons/icons';
import { useT } from '../lib/i18n';
import { COUNTRIES } from '../lib/countries';
import { Country, countryName } from '../lib/phone';
import Flag from './Flag';
import BottomSheet from './BottomSheet';
import './CountrySheet.css';

interface Props {
  isOpen: boolean;
  current: Country;
  onPick: (c: Country) => void;
  onClose: () => void;
}

/** Calling-code picker for phone fields: the current country first, the rest by name, with search. */
const CountrySheet: React.FC<Props> = ({ isOpen, current, onPick, onClose }) => {
  const { t, lang } = useT();
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const named = COUNTRIES.map(c => ({ c, name: countryName(c.iso, lang) }));
    named.sort((a, b) => a.name.localeCompare(b.name, lang));
    const own = named.findIndex(x => x.c.iso === current.iso);
    if (own > 0) named.unshift(...named.splice(own, 1));
    return named;
  }, [lang, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim().toLowerCase().replace(/^\+/, '');
  const shown = q
    ? list.filter(({ c, name }) => name.toLowerCase().includes(q) || c.code.startsWith(q) || c.iso.toLowerCase() === q)
    : list;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => { onClose(); setQuery(''); }}
      className="phone-countries"
      scroll={false}
    >
      <div className="phone-countries__head">
        <div className="sheet__title phone-countries__title">{t('phone.country')}</div>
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
          <button key={c.iso} className={`phone-countries__item${c.iso === current.iso ? ' on' : ''}`} onClick={() => onPick(c)}>
            <Flag iso={c.iso} size={26} />
            <span className="phone-countries__name">{name}</span>
            <span className="phone-countries__code">+{c.code}</span>
            {c.iso === current.iso && <IonIcon icon={checkmarkOutline} />}
          </button>
        ))}
        {!shown.length && <div className="phone-countries__empty">{t('proj.noResults')}</div>}
      </div>
    </BottomSheet>
  );
};

export default CountrySheet;
