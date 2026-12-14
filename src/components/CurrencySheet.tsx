import React, { useMemo, useState } from 'react';
import { IonIcon, IonSearchbar } from '@ionic/react';
import { checkmarkOutline } from 'ionicons/icons';
import { useT } from '../lib/i18n';
import { CURRENCIES } from '../lib/region';
import { currencyName, currencySymbol } from '../lib/format';
import BottomSheet from './BottomSheet';
import './CountrySheet.css';

interface Props {
  isOpen: boolean;
  current: string;
  onPick: (currency: string) => void;
  onClose: () => void;
}

/** The master's currency: the current one first, the rest by name, with search. Looks like the country picker. */
const CurrencySheet: React.FC<Props> = ({ isOpen, current, onPick, onClose }) => {
  const { t, lang } = useT();
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const named = CURRENCIES.map(code => ({ code, name: currencyName(code), sym: currencySymbol(code) }));
    named.sort((a, b) => a.name.localeCompare(b.name, lang));
    const own = named.findIndex(x => x.code === current);
    if (own > 0) named.unshift(...named.splice(own, 1));
    return named;
  }, [lang, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim().toLowerCase();
  const shown = q
    ? list.filter(({ code, name, sym }) => name.toLowerCase().includes(q) || code.toLowerCase().startsWith(q) || sym.toLowerCase() === q)
    : list;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => { onClose(); setQuery(''); }}
      className="phone-countries"
      scroll={false}
    >
      <div className="phone-countries__head">
        <div className="sheet__title phone-countries__title">{t('cur.title')}</div>
        <div className="phone-countries__note">{t('cur.note')}</div>
        <IonSearchbar
          value={query}
          onIonInput={e => setQuery(e.detail.value ?? '')}
          placeholder={t('cur.search')}
          debounce={0}
          className="phone-countries__search"
        />
      </div>
      <div className="phone-countries__list">
        {shown.map(({ code, name, sym }) => (
          <button key={code} className={`phone-countries__item${code === current ? ' on' : ''}`} onClick={() => onPick(code)}>
            <span className="phone-countries__sym">{sym}</span>
            <span className="phone-countries__name">{name}</span>
            <span className="phone-countries__code">{code}</span>
            {code === current && <IonIcon icon={checkmarkOutline} />}
          </button>
        ))}
        {!shown.length && <div className="phone-countries__empty">{t('proj.noResults')}</div>}
      </div>
    </BottomSheet>
  );
};

export default CurrencySheet;
