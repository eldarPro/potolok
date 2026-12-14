import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useT } from './i18n';
import { loadCurrency } from './currency';
import { APPLIED_EVENT, CHANGED_EVENT } from './dataEvents';
import { currencySymbol, fmtMoney, fmtMoneyPrice } from './format';

// Which currency a screen shows money in: the master's (price lists, totals) or,
// under <CurrencyScope>, the project's own.

const MasterCtx = createContext<string>('RUB');
const ScopeCtx = createContext<string | null>(null);

export const MoneyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currency, setCurrency] = useState(loadCurrency);
  useEffect(() => {
    const reload = () => setCurrency(loadCurrency());
    window.addEventListener(CHANGED_EVENT, reload);
    window.addEventListener(APPLIED_EVENT, reload);
    return () => { window.removeEventListener(CHANGED_EVENT, reload); window.removeEventListener(APPLIED_EVENT, reload); };
  }, []);
  return <MasterCtx.Provider value={currency}>{children}</MasterCtx.Provider>;
};

/** Money inside shows in this currency (a project's screens) */
export const CurrencyScope: React.FC<{ currency: string; children: React.ReactNode }> = ({ currency, children }) =>
  <ScopeCtx.Provider value={currency}>{children}</ScopeCtx.Provider>;

/** The master's currency, whatever scope the screen is in */
export const useMasterCurrency = () => useContext(MasterCtx);

export interface Money {
  currency: string;
  /** «12 500 ₽» */
  fmt: (v: number) => string;
  /** «1 250,5 ₽» */
  price: (v: number) => string;
  /** «₽» */
  sym: string;
}

export const moneyIn = (currency: string): Money => ({
  currency,
  fmt: v => fmtMoney(v, currency),
  price: v => fmtMoneyPrice(v, currency),
  sym: currencySymbol(currency),
});

export function useMoney(): Money {
  const master = useContext(MasterCtx);
  const scoped = useContext(ScopeCtx);
  const { lang } = useT(); // formats follow the language
  const currency = scoped ?? master;
  return useMemo(() => moneyIn(currency), [currency, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}
