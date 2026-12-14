import React, { useState } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronForwardOutline } from 'ionicons/icons';
import { useT } from '../lib/i18n';
import { useUnits, saveUnitPrefs } from '../lib/useUnits';
import { INCH_PRECISIONS, drawCm, fmtFtIn, fracText } from '../lib/units';
import { ScaleMode, loadScaleMode, saveScaleMode } from '../lib/lightScales';
import { currencyName, currencySymbol, fmtMoney } from '../lib/format';
import BottomSheet from './BottomSheet';
import './UnitsSheet.css';

interface Props {
  isOpen: boolean;
  currency: string;
  onCurrency: () => void;
  onClose: () => void;
}

/** «Единицы и валюта»: metres or feet, cm or mm / how inches are shown, the currency, light set-out — with a live example */
const UnitsSheet: React.FC<Props> = ({ isOpen, currency, onCurrency, onClose }) => {
  const { t } = useT();
  const u = useUnits();
  const { prefs } = u;
  const imp = u.imperial;
  const sample = 200; // a 2 m wall
  const [scale, setScale] = useState<ScaleMode>(loadScaleMode);
  const pickScale = (m: ScaleMode) => { saveScaleMode(m); setScale(m); };

  // a tiny set-out line: three lights, numbered as gaps or from the corner
  const scaleCard = (m: ScaleMode) => {
    const xs = [40, 90, 133];
    // round numbers in the master's units: cm (mm) or whole inches
    const nums = imp ? (m === 'chain' ? [18, 16, 14] : [18, 34, 48]) : m === 'chain' ? [45, 40, 35] : [45, 85, 120];
    const label = (n: number) => (imp ? `${n}″` : drawCm(n, prefs));
    const at = m === 'chain' ? [20, 65, 112] : [40, 90, 126];
    return (
      <button key={m} type="button" className={`units-sheet__card${scale === m ? ' units-sheet__card--on' : ''}`} onClick={() => pickScale(m)}>
        <b>{t(m === 'chain' ? 'units.chain' : 'units.corner')}</b>
        <span>{t(m === 'chain' ? 'units.chainHint' : 'units.cornerHint')}</span>
        <svg viewBox="0 0 140 22" width="100%" height="22" aria-hidden>
          <line x1="2" y1="12" x2="138" y2="12" />
          {nums.map((c, i) => <text key={i} x={at[i]} y="9">{label(c)}</text>)}
          {xs.map(x => <circle key={x} cx={x} cy="12" r="3" />)}
        </svg>
      </button>
    );
  };

  const chip = (on: boolean, label: React.ReactNode, onClick: () => void, key?: React.Key) => (
    <button key={key} type="button" className={`units-sheet__chip${on ? ' units-sheet__chip--on' : ''}`} onClick={onClick}>{label}</button>
  );

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} className="units-sheet">
      <div className="sheet__content units-sheet__content">
        <div className="sheet__title">{t('units.title')}</div>

        <div className="units-sheet__group">{t('units.system')}</div>
        <div className="units-sheet__seg">
          {(['metric', 'imperial'] as const).map(s => (
            <button key={s} type="button" className={prefs.system === s ? 'on' : ''} onClick={() => saveUnitPrefs({ system: s })}>
              {t(s === 'metric' ? 'units.metric' : 'units.imperial')}
            </button>
          ))}
        </div>

        <div className="units-sheet__group">{t('units.drawing')}</div>
        {imp ? <>
          <div className="units-sheet__chips">
            {chip(prefs.style === 'ftin', <>{t('units.ftin')} · {fmtFtIn(sample, { ...prefs, style: 'ftin' })}</>, () => saveUnitPrefs({ style: 'ftin' }))}
            {chip(prefs.style === 'in', <>{t('units.inOnly')} · {fmtFtIn(sample, { ...prefs, style: 'in' })}</>, () => saveUnitPrefs({ style: 'in' }))}
          </div>
          <div className="units-sheet__group">{t('units.precision')}</div>
          <div className="units-sheet__chips">
            {INCH_PRECISIONS.map(p => chip(prefs.precision === p, `${fracText(1, p)}″`, () => saveUnitPrefs({ precision: p }), p))}
          </div>
          <div className="units-sheet__note">{t('units.imperialNote')}</div>
        </> : <>
          <div className="units-sheet__chips">
            {chip(prefs.metric !== 'mm', <>{t('units.cm')} · {drawCm(sample, { ...prefs, metric: 'cm' })}</>, () => saveUnitPrefs({ metric: 'cm' }))}
            {chip(prefs.metric === 'mm', <>{t('units.mm')} · {drawCm(sample, { ...prefs, metric: 'mm' })}</>, () => saveUnitPrefs({ metric: 'mm' }))}
          </div>
          <div className="units-sheet__note">{t('units.metricNote')}</div>
        </>}

        <div className="units-sheet__group">{t('units.currency')}</div>
        <button type="button" className="units-sheet__row" onClick={onCurrency}>
          <span><b>{currencySymbol(currency)}</b> {currencyName(currency)}</span>
          <IonIcon icon={chevronForwardOutline} />
        </button>

        <div className="units-sheet__group">{t('units.lights')}</div>
        <div className="units-sheet__cards">{(['chain', 'corner'] as const).map(scaleCard)}</div>
        <div className="units-sheet__note">{t('units.lightsNote')}</div>

        <div className="units-sheet__sample">
          {t('units.sample')}: {t('units.sampleWall')} <b>{u.cm(sample)}</b> · <b>{u.area(2)}</b> · {t('units.samplePerimeter')} <b>{u.len(6)}</b> · <b>{fmtMoney(1250, currency)}</b>
        </div>
      </div>
    </BottomSheet>
  );
};

export default UnitsSheet;
