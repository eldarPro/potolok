import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import {
  businessOutline, calculatorOutline, callOutline, chevronBackOutline, cloudOfflineOutline,
  pencilOutline, sparklesOutline, walletOutline,
} from 'ionicons/icons';
import { useT } from '../lib/i18n';
import {
  AUTH_MODE, AuthError, AuthSession, CallRequest, POLL_MS, STUB_CONFIRM_MS,
  checkCall, requestCall,
} from '../lib/auth';
import { cachedBillingEnabled, fetchBillingEnabled } from '../lib/billing';
import { countryByIso, defaultCountryIso, formatE164, formatIntl, isValidLocal, toE164 } from '../lib/phone';
import PhoneInput from '../components/PhoneInput';
import brandMark from '../assets/brand/mark.svg';
import '../components/ActionButton.css';
import './Welcome.css';

const SLIDES = 2;

/** The whole job on one slide: measure → try-on → estimate → workshop */
const FLOW = [
  { icon: pencilOutline, n: 1 },
  { icon: sparklesOutline, n: 2 },
  { icon: calculatorOutline, n: 3 },
  { icon: businessOutline, n: 4 },
];

interface Props {
  onSignedIn: (s: AuthSession) => void;
}

/** First launch: one slide with the whole flow, then sign-in by phone with a confirmation call. */
const Welcome: React.FC<Props> = ({ onSignedIn }) => {
  const { t, lang } = useT();
  const track = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  // «7 дней бесплатно» only while subscriptions are on (switched in /admin)
  const [billingEnabled, setBillingEnabled] = useState(cachedBillingEnabled);
  useEffect(() => {
    let alive = true;
    void fetchBillingEnabled().then(v => { if (alive) setBillingEnabled(v); });
    return () => { alive = false; };
  }, []);
  const [country, setCountry] = useState(() => countryByIso(defaultCountryIso(navigator.languages ?? [navigator.language], lang)));
  const [local, setLocal] = useState('');
  const [call, setCall] = useState<CallRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const goTo = (i: number) => {
    const el = track.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  const onScroll = () => {
    const el = track.current;
    if (el) setSlide(Math.round(el.scrollLeft / el.clientWidth));
  };

  // back from the call screen (change number / timed out) — land on the sign-in slide again
  useLayoutEffect(() => {
    const el = track.current;
    if (!call && el) el.scrollLeft = slide * el.clientWidth;
  }, [call]); // eslint-disable-line react-hooks/exhaustive-deps

  // wait for the call: ask the server every POLL_MS; a dropped connection just retries
  useEffect(() => {
    if (!call) return;
    const phone = toE164(country, local);
    let alive = true;
    const id = setInterval(async () => {
      try {
        const r = await checkCall(call.requestId, phone);
        if (!alive) return;
        if (r.status === 'verified') { clearInterval(id); onSignedIn(r.session); }
        else if (r.status === 'expired') { clearInterval(id); setCall(null); setError(t('auth.expired')); }
      } catch (e) {
        if (alive && e instanceof AuthError && e.code === 'server') { clearInterval(id); setCall(null); setError(t('auth.callError')); }
      }
    }, POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [call]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    if (!isValidLocal(local, country)) { setError(t('auth.badPhone')); return; }
    setBusy(true); setError('');
    try {
      setCall(await requestCall(toE164(country, local)));
    } catch (e) {
      setError(t(e instanceof AuthError && e.code === 'network' ? 'auth.netError' : 'auth.callError'));
    } finally {
      setBusy(false);
    }
  };

  if (call) {
    return (
      <div className="welcome welcome--call">
        <div className="blue-hero welcome__hero">
          <button className="welcome__back" onClick={() => setCall(null)} aria-label={t('auth.back')}>
            <IonIcon icon={chevronBackOutline} />
            <span>{t('auth.callTitle')}</span>
          </button>
          <p>{formatIntl(country, local)}</p>
        </div>
        <div className="welcome__card blue-hero-overlap">
          <div className="welcome__call-icon"><IonIcon icon={callOutline} /></div>
          <div className="welcome__call-free">{t('auth.callFree')}</div>
          <a className="welcome__call-btn" href={`tel:${call.phoneToCall}`}>
            <IonIcon icon={callOutline} />
            <span>{formatE164(call.phoneToCall)}</span>
          </a>
          <div className="welcome__waiting">
            <IonSpinner name="dots" />
            <span>{t('auth.waiting')}</span>
          </div>
          {AUTH_MODE === 'stub' && <div className="welcome__hint">{t('auth.stubHint', { s: STUB_CONFIRM_MS / 1000 })}</div>}
          <button className="welcome__link" onClick={() => setCall(null)}>{t('auth.changePhone')}</button>
        </div>
      </div>
    );
  }

  const last = slide === SLIDES - 1;

  return (
    <div className="welcome">
      <div className="welcome__track" ref={track} onScroll={onScroll}>
        <section className="welcome__slide welcome__slide--flow">
          <h1>{t('auth.flowTitle')}</h1>
          <ol className="welcome__flow">
            {FLOW.map(({ icon, n }) => (
              <li key={n}>
                <span className="welcome__flow-icon"><IonIcon icon={icon} /></span>
                <div>
                  <b>{t(`auth.f${n}Title`)}</b>
                  <span>{t(`auth.f${n}Text`)}</span>
                </div>
              </li>
            ))}
          </ol>
          <div className="welcome__chips">
            <span><IonIcon icon={cloudOfflineOutline} />{t('auth.offline')}</span>
            <span><IonIcon icon={walletOutline} />{t('auth.statusAdv')}</span>
          </div>
        </section>

        <section className="welcome__slide welcome__slide--login">
          <img className="welcome__logo" src={brandMark} alt="RoomLine" />
          <h1>{t('auth.startTitle')}</h1>
          {billingEnabled && <p>{t('auth.trial')}</p>}
          <form className="welcome__form" onSubmit={e => { e.preventDefault(); start(); }}>
            <label className="welcome__label" htmlFor="welcome-phone">{t('auth.phone')}</label>
            <PhoneInput
              id="welcome-phone"
              country={country}
              local={local}
              invalid={!!error}
              onChange={(c, l) => { setCountry(c); setLocal(l); setError(''); }}
            />
            {error && <div className="welcome__error">{error}</div>}
            <button type="submit" className="action-btn action-btn--solid action-btn--expand" disabled={busy}>
              {busy ? <IonSpinner name="dots" /> : t('auth.continue')}
            </button>
          </form>
        </section>
      </div>

      <div className="welcome__bottom">
        <div className="welcome__dots">
          {Array.from({ length: SLIDES }, (_, i) => <i key={i} className={i === slide ? 'on' : ''} onClick={() => goTo(i)} />)}
        </div>
        {last
          ? <p className="welcome__legal">{t('auth.legal')}</p>
          : <button className="action-btn action-btn--expand" onClick={() => goTo(slide + 1)}>{t('auth.begin')}</button>}
      </div>
    </div>
  );
};

export default Welcome;
