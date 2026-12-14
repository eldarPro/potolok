import React, { useEffect, useRef, useState } from 'react';
import { IonSpinner } from '@ionic/react';
import { useT } from '../lib/i18n';
import {
  AUTH_MODE, AuthError, AuthSession, CodeChannel, CodeState, CodeStatus, POLL_MS, STUB_CALL_CODE, STUB_CONFIRM_MS, STUB_SMS_CODE,
  isCodeChannel, pollCode, sendCode, verifyCode,
} from '../lib/auth';
import BottomSheet from './BottomSheet';
import { NumInput } from './NumPad';
import './SignInSheet.css';

interface Props {
  /** the attempt the server started; null = closed */
  start: CodeState | null;
  /** E.164 */
  phone: string;
  /** the number as the master typed it, for the texts */
  shown: string;
  onSignedIn: (s: AuthSession) => void;
  /** closed: swiped down, «Изменить» (no error), or the attempt ended with `error` */
  onClose: (error?: string) => void;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Channel marks: our own drawings (a paper plane, a speech bubble, a handset), not the services' logos.
const ICONS: Record<CodeChannel, React.ReactNode> = {
  telegram: <svg viewBox="0 0 24 24" aria-hidden><path fill="#fff" d="M20.6 4.2 3.4 10.9c-.9.4-.9 1.2 0 1.5l4.3 1.4 1.7 5.2c.2.6.9.8 1.3.3l2.4-2.3 4.4 3.2c.6.4 1.2.2 1.4-.6L21.9 5.6c.2-1-.4-1.7-1.3-1.4Zm-3.3 3.6-7.6 6.9-.3 3-1.3-4 9-6.2c.3-.2.5 0 .2.3Z" /></svg>,
  whatsapp: (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2Z" stroke="#fff" strokeWidth="1.9" strokeLinejoin="round" />
      <path fill="#fff" d="M9.3 7.6c.3 0 .5.1.6.4l.7 1.6c.1.3 0 .5-.1.7l-.5.6c.6 1.2 1.6 2.2 2.8 2.8l.6-.5c.2-.2.5-.2.7-.1l1.6.7c.3.1.4.4.4.6 0 1-.8 1.8-1.8 1.8A6.8 6.8 0 0 1 7.5 9.4c0-1 .8-1.8 1.8-1.8Z" />
    </svg>
  ),
  flash_call: <svg viewBox="0 0 24 24" aria-hidden><path fill="#fff" d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z" /></svg>,
  sms: <svg viewBox="0 0 24 24" aria-hidden><path fill="#fff" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 3.5V6a2 2 0 0 1 2-2Zm3 6.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" /></svg>,
};

const Mark: React.FC<{ c: CodeChannel; size?: 'sm' | 'lg' }> = ({ c, size = 'lg' }) =>
  <span className={`signin__ic signin__ic--${c} signin__ic--${size}`}>{ICONS[c]}</span>;

/** Texts of each channel: the card in the choice, the code screen, the pad. */
const VIEW = {
  telegram: { card: 'auth.tgCard', cardSub: 'auth.tgFrom', title: 'auth.tgTitle', pad: 'auth.padTg', hint: 'auth.hintTg' },
  whatsapp: { card: 'auth.waCard', cardSub: 'auth.waFrom', title: 'auth.waTitle', pad: 'auth.padWa', hint: 'auth.hintWa' },
  flash_call: { card: 'auth.callCard', cardSub: 'auth.callHint', title: 'auth.flashTitle', pad: 'auth.padCall', hint: 'auth.hintCall' },
  sms: { card: 'auth.smsCard', cardSub: 'auth.smsFrom', title: 'auth.smsTitle', pad: 'auth.padSms', hint: 'auth.hintSms' },
} as const;

/** The order the cards are shown in, Telegram first: it is the fastest. */
const ORDER: CodeChannel[] = ['telegram', 'whatsapp', 'flash_call', 'sms'];

/**
 * Sign-in over the phone slide (design A, screenshots/auth-channel-choice):
 * the operator's window when the server sent it; otherwise, or when it was
 * not confirmed, three cards — a code in Telegram, in WhatsApp or a call —
 * and then the code over the pad with «Ещё раз» and «Другой способ».
 */
const SignInSheet: React.FC<Props> = ({ start, phone, shown, onSignedIn, onClose }) => {
  const { t } = useT();
  const [state, setState] = useState<CodeState | null>(start);
  // the master's own step back to the cards (or the limit screen) over what the server says
  const [view, setView] = useState<'server' | 'choose' | 'limit'>('server');
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const resendAt = useRef(0);
  const resendFull = useRef(1);
  const retryAt = useRef(0);
  const callAt = useRef(0);
  const closedWith = useRef<string | undefined>(undefined);
  // the field takes focus (and opens the pad) only once the sheet is up: focus during its slide-in is lost
  const [presented, setPresented] = useState(false);
  const open = !!start;

  const current = useRef<CodeState | null>(null);

  const apply = (s: CodeState) => {
    const prev = current.current;
    const fresh = prev?.channel !== s.channel || prev.requestId !== s.requestId;
    // a new code starts with empty cells
    if (fresh || (s.attemptsLeft ?? 0) > (prev?.attemptsLeft ?? 0)) { setCode(''); setWrong(false); }
    current.current = s;
    setState(s);
    if (fresh || s.resendIn > Math.ceil((resendAt.current - Date.now()) / 1000)) resendFull.current = Math.max(1, s.resendIn);
    resendAt.current = Date.now() + s.resendIn * 1000;
    retryAt.current = s.retryIn != null ? Date.now() + s.retryIn * 1000 : 0;
    callAt.current = Date.now() + s.callIn * 1000;
    setNow(Date.now());
  };

  useEffect(() => {
    if (start) { closedWith.current = undefined; setView('server'); setSendFailed(false); apply(start); }
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (error?: string) => { closedWith.current = error; onClose(error); };

  const handle = (r: CodeStatus) => {
    if (r.status === 'verified') onSignedIn(r.session);
    else if (r.status === 'expired') finish(t('auth.expired'));
    else {
      apply(r.state);
      // the wrong digits stay red until the first new digit (the field itself is empty then)
      if (r.status === 'wrong') setWrong(true);
    }
  };

  const fail = (e: unknown) => {
    if (e instanceof AuthError && e.code === 'server') finish(t('auth.codeError'));
  };

  // the window may be confirmed or turn into the choice; a code may turn out undelivered: ask every POLL_MS
  const channel = state?.channel;
  useEffect(() => {
    if (!open || !state || channel === 'choose' || channel === 'sms') return;
    let alive = true;
    const id = setInterval(async () => {
      try {
        const r = await pollCode(state.requestId, phone);
        if (alive) handle(r);
      } catch (e) {
        if (alive) fail(e); // a dropped connection just retries
      }
    }, POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [open, state?.requestId, channel]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Ещё раз через 0:42» and the limit's countdown
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [open]);

  const submit = async (value = code) => {
    if (!state?.codeLength || value.length < state.codeLength || busy) return;
    setBusy(true);
    try { handle(await verifyCode(state.requestId, phone, value)); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const send = async (c: CodeChannel) => {
    if (!state || busy) return;
    setBusy(true);
    setSendFailed(false);
    try {
      const r = await sendCode(state.requestId, phone, c);
      handle(r);
      if (r.status !== 'pending') return;
      if (r.error && !r.state.channels.length) setView('limit');
      else if (r.error === 'code_unavailable') { setSendFailed(true); setView('choose'); }
      else if (!r.error) setView('server');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const typed = (v: string) => {
    setCode(v);
    setWrong(false);
    if (state?.codeLength && v.length === state.codeLength) void submit(v);
  };

  const s = state;
  const coded = s && isCodeChannel(s.channel) ? s.channel : null;
  const screen = !s ? null
    : view === 'limit' || (view === 'choose' || s.channel === 'choose') && !s.channels.length ? 'limit'
      : view === 'choose' || s.channel === 'choose' ? 'choose'
        : s.channel === 'push' ? 'push' : 'code';
  const resendLeft = Math.max(0, Math.ceil((resendAt.current - now) / 1000));
  const retryLeft = Math.max(0, Math.ceil((retryAt.current - now) / 1000));
  const callLeft = Math.max(0, Math.ceil((callAt.current - now) / 1000));
  const n = s?.codeLength ?? 4;

  const change = <button type="button" className="signin__inline" onClick={() => finish('')}>{t('auth.change')}</button>;
  const other = <button type="button" className="signin__link" onClick={() => { setSendFailed(false); setView('choose'); }}>{t('auth.otherWay')}</button>;

  return (
    <BottomSheet
      isOpen={open}
      onDidPresent={() => setPresented(true)}
      onClose={() => { setPresented(false); if (closedWith.current === undefined) onClose(); }}
      className="signin-sheet"
    >
      <div className="sheet__content signin numpad-reserve">
        <div className="sheet__handle signin__handle" />

        {/* A1 — the operator's window */}
        {screen === 'push' && (
          <>
            <div className="signin__ill" aria-hidden>
              <i className="signin__ring" /><i className="signin__ring signin__ring--2" /><i className="signin__ring signin__ring--3" />
              <div className="signin__device">
                <div className="signin__screen">
                  <div className="signin__dialog">
                    <b>{t('auth.pushOperator')}</b>
                    {t('auth.pushDialog')}
                    <div className="signin__dialog-bt"><span>{t('auth.pushCancel')}</span><em>{t('auth.pushOk')}</em></div>
                  </div>
                </div>
              </div>
            </div>
            <div>
              <h2 className="signin__title">{t('auth.pushTitle')}</h2>
              <p className="signin__text">{t('auth.pushText', { phone: shown })}</p>
            </div>
            <div className="signin__wait"><IonSpinner name="crescent" />{t('auth.pushWaiting')}</div>
            {AUTH_MODE === 'stub' && <div className="signin__hint">{t('auth.stubHint', { s: STUB_CONFIRM_MS / 1000 })}</div>}
            <button type="button" className="signin__ghost" onClick={() => setView('choose')}>{t('auth.pushOther')}</button>
          </>
        )}

        {/* A2 / X2 — the choice */}
        {s && screen === 'choose' && (
          <>
            {s.channel === 'choose' && s.reason === 'push_failed' && (
              <div className="signin__why" role="status"><span aria-hidden>⚠️</span>{t('auth.pushFailed')}</div>
            )}
            <div>
              <h2 className="signin__title">{t('auth.chooseTitle')}</h2>
              <p className="signin__text">{shown} · {change}</p>
            </div>
            <div className="signin__cards">
              {ORDER.filter(c => c !== 'sms' || s.channels.includes('sms')).map(c => {
                const off = !s.channels.includes(c);
                // the provider calls a number at most once a minute
                const later = !off && c === 'flash_call' && callLeft > 0;
                return (
                  <button key={c} type="button" className={`signin__card${c === 'telegram' && !off ? ' signin__card--rec' : ''}`}
                    disabled={off || later || busy} onClick={() => send(c)} data-channel={c}>
                    <Mark c={c} />
                    <span className="signin__card-tx">
                      <b>{t(VIEW[c].card)}{c === 'telegram' && <em className="signin__tag">{t('auth.faster')}</em>}</b>
                      <small>{off ? t('auth.cardUsed') : later ? t('auth.callLater', { t: mmss(callLeft) }) : t(VIEW[c].cardSub, { n: 4 })}</small>
                    </span>
                    {busy ? null : <span className="signin__chev" aria-hidden>›</span>}
                  </button>
                );
              })}
            </div>
            {sendFailed && <div className="signin__error">{t('auth.sendFailed')}</div>}
          </>
        )}

        {/* A3–A6 — the code over the pad */}
        {s && coded && screen === 'code' && (
          <>
            <div className="signin__head">
              <Mark c={coded} />
              <div>
                <h2 className="signin__title">{t(VIEW[coded].title)}</h2>
                <p className="signin__text">
                  {shown} · {change}
                </p>
              </div>
            </div>

            {/* where the code comes from and what to type: no sample digits, they get typed by mistake */}
            <div className="signin__msg">
              <Mark c={coded} size="sm" />
              <p>{t(VIEW[coded].hint, { n })}</p>
            </div>

            <div className={`signin__cells${wrong ? ' signin__cells--err' : ''}`}>
              {Array.from({ length: n }, (_, i) => (
                <span key={i} className={i < code.length ? 'on' : i === code.length && !wrong ? 'cur' : ''}>{code[i] ?? ''}</span>
              ))}
              {presented && <NumInput
                key={`${s.requestId}-${s.channel}`}
                className="signin__input"
                aria-label={t(VIEW[coded].pad, { n })}
                value={wrong ? '' : code}
                onChange={typed}
                onEnter={() => { if (!wrong) void submit(); }}
                code={n}
                label={t(VIEW[coded].pad, { n })}
                enterLabel={t('auth.signIn')}
                enterDisabled={wrong || code.length < n || busy}
                autoFocus
                pinned
              />}
            </div>

            {wrong && s.attemptsLeft != null && (
              <div className="signin__error">{s.attemptsLeft > 0 ? t('auth.codeWrong', { n: s.attemptsLeft }) : t('auth.codeLocked')}</div>
            )}
            {!wrong && s.reason === 'undelivered' && <div className="signin__error">{t('auth.undelivered')}</div>}
            {AUTH_MODE === 'stub' && (
              <div className="signin__hint">{t('auth.stubCode', { code: coded === 'flash_call' ? STUB_CALL_CODE : STUB_SMS_CODE })}</div>
            )}

            <div className="signin__row">
              {!s.channels.includes(coded)
                ? <span />
                : resendLeft > 0
                  ? (
                    <span className="signin__timer">
                      <i style={{ '--p': `${Math.round((resendLeft / resendFull.current) * 100)}%` } as React.CSSProperties} />
                      {t('auth.resendIn', { t: mmss(resendLeft) })}
                    </span>
                  )
                  : <button type="button" className="signin__link" onClick={() => send(coded)} disabled={busy || resendLeft > 0}>{t('auth.resendNow')}</button>}
              {other}
            </div>
          </>
        )}

        {/* X1 — too many codes */}
        {s && screen === 'limit' && (
          <>
            <div className="signin__limit">
              <span className="signin__clock" aria-hidden>⏳</span>
              <h2 className="signin__title">{t('auth.limitTitle')}</h2>
              <p className="signin__text">
                {retryLeft > 0 ? t('auth.limitIn', { t: mmss(retryLeft) }) : t('auth.limitLater')}
                {coded && <><br />{t('auth.limitLast')}</>}
              </p>
            </div>
            {coded && <button type="button" className="signin__primary" onClick={() => setView('server')}>{t('auth.limitEnter')}</button>}
            <button type="button" className="signin__link signin__link--center" onClick={() => finish('')}>{t('auth.changePhone')}</button>
          </>
        )}
      </div>
    </BottomSheet>
  );
};

export default SignInSheet;
