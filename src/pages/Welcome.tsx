import React, { useEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import {
  businessOutline, calculatorOutline, cloudOfflineOutline, pencilOutline, sparklesOutline, walletOutline,
} from 'ionicons/icons';
import { useT } from '../lib/i18n';
import { siteLinks } from '../lib/site';
import { AuthError, AuthSession, CodeState, requestCode } from '../lib/auth';
import { cachedBillingEnabled, fetchBillingEnabled } from '../lib/billing';
import { countryByIso, defaultCountryIso, formatIntl, isValidLocal, toE164 } from '../lib/phone';
import PhoneInput from '../components/PhoneInput';
import SignInSheet from '../components/SignInSheet';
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

/** First launch: one slide with the whole flow, then sign-in by phone; the confirmation runs in a sheet over it. */
const Welcome: React.FC<Props> = ({ onSignedIn }) => {
  const { t, lang } = useT();
  // «…соглашаетесь с {offer} и {privacy}»: the two placeholders become links to the documents
  const legalText = () => {
    const links = siteLinks(lang);
    const words: Record<string, [string, string]> = {
      offer: [t('auth.legalOffer'), links.offer],
      privacy: [t('auth.legalPrivacy'), links.privacy],
    };
    return t('auth.legal').split(/\{(offer|privacy)\}/).map((part, i) => i % 2
      ? <a key={i} href={words[part][1]} target="_blank" rel="noopener noreferrer">{words[part][0]}</a>
      : part);
  };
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
  const [attempt, setAttempt] = useState<CodeState | null>(null);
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

  const start = async () => {
    if (!isValidLocal(local, country)) { setError(t('auth.badPhone')); return; }
    setBusy(true); setError('');
    try {
      setAttempt(await requestCode(toE164(country, local)));
    } catch (e) {
      setError(t(e instanceof AuthError && e.code === 'network' ? 'auth.netError' : 'auth.codeError'));
    } finally {
      setBusy(false);
    }
  };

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
          ? <p className="welcome__legal">{legalText()}</p>
          : <button className="action-btn action-btn--expand" onClick={() => goTo(slide + 1)}>{t('auth.begin')}</button>}
      </div>

      <SignInSheet
        start={attempt}
        phone={toE164(country, local)}
        shown={formatIntl(country, local)}
        onSignedIn={onSignedIn}
        onClose={e => { setAttempt(null); if (e) setError(e); }}
      />
    </div>
  );
};

export default Welcome;
