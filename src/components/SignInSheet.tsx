import React, { useEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { callOutline, chatbubbleEllipsesOutline } from 'ionicons/icons';
import { useT } from '../lib/i18n';
import {
  AUTH_MODE, AuthError, AuthSession, CodeState, CodeStatus, POLL_MS, STUB_CALL_CODE, STUB_CONFIRM_MS, STUB_SMS_CODE,
  nextChannel, pollCode, verifyCode,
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
  /** closed: swiped down, «Изменить номер» (no error), or the attempt ended with `error` */
  onClose: (error?: string) => void;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Sign-in over the phone slide: waits for the operator's push, then takes the
 * digits of the incoming call or the SMS code. The server decides the channel;
 * the sheet only shows it and asks for the next one.
 */
const SignInSheet: React.FC<Props> = ({ start, phone, shown, onSignedIn, onClose }) => {
  const { t } = useT();
  const [state, setState] = useState<CodeState | null>(start);
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const deadline = useRef(0);
  const closedWith = useRef<string | undefined>(undefined);
  // the field takes focus (and opens the pad) only once the sheet is up: focus during its slide-in is lost
  const [presented, setPresented] = useState(false);
  const open = !!start;

  const current = useRef<CodeState | null>(null);

  const apply = (s: CodeState) => {
    // a new channel starts with empty cells
    if (current.current?.channel !== s.channel || current.current.requestId !== s.requestId) { setCode(''); setWrong(false); }
    current.current = s;
    setState(s);
    deadline.current = Date.now() + s.nextIn * 1000;
    setNow(Date.now());
  };

  useEffect(() => {
    if (start) { closedWith.current = undefined; apply(start); }
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (error?: string) => { closedWith.current = error; onClose(error); };

  const handle = (r: CodeStatus) => {
    if (r.status === 'verified') onSignedIn(r.session);
    else if (r.status === 'expired') finish(t('auth.expired'));
    else {
      apply(r.state);
      // the wrong digits stay red for a moment, then the cells empty for another try
      if (r.status === 'wrong') { setWrong(true); setTimeout(() => setCode(''), 700); }
    }
  };

  const fail = (e: unknown) => {
    if (e instanceof AuthError && e.code === 'server') finish(t('auth.codeError'));
  };

  // the push may be confirmed and the server may switch the channel on its own: ask every POLL_MS
  const channel = state?.channel;
  useEffect(() => {
    if (!open || !state || channel === 'sms') return;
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

  // the «Прислать SMS через 0:42» countdown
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

  const next = async () => {
    if (!state || busy) return;
    setBusy(true);
    try { handle(await nextChannel(state.requestId, phone)); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const typed = (v: string) => {
    setCode(v);
    setWrong(false);
    if (state?.codeLength && v.length === state.codeLength) void submit(v);
  };

  const s = state;
  const left = Math.max(0, Math.ceil((deadline.current - now) / 1000));
  const n = s?.codeLength ?? 4;

  const resend = s && s.channel !== 'push' && (
    !s.nextChannel
      ? <span className="signin__muted">{t('auth.smsLimit')}</span>
      : left > 0
        ? (
          <span className="signin__timer">
            <i style={{ '--p': `${Math.round((left / Math.max(1, s.nextIn || left)) * 100)}%` } as React.CSSProperties} />
            {t(s.channel === 'sms' ? 'auth.resendIn' : 'auth.smsIn', { t: mmss(left) })}
          </span>
        )
        : <button type="button" className="signin__link" onClick={next} disabled={busy}>{t(s.channel === 'sms' ? 'auth.resendNow' : 'auth.smsNow')}</button>
  );

  return (
    <BottomSheet
      isOpen={open}
      onDidPresent={() => setPresented(true)}
      onClose={() => { setPresented(false); if (closedWith.current === undefined) onClose(); }}
      className="signin-sheet"
    >
      <div className="sheet__content signin numpad-reserve">
        <div className="sheet__handle signin__handle" />
        {s?.channel === 'push' && (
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
            <h2 className="signin__title">{t('auth.pushTitle')}</h2>
            <p className="signin__text">{t('auth.pushText', { phone: shown })}</p>
            <div className="signin__wait"><IonSpinner name="crescent" />{t('auth.pushWaiting')}</div>
            {AUTH_MODE === 'stub' && <div className="signin__hint">{t('auth.stubHint', { s: STUB_CONFIRM_MS / 1000 })}</div>}
            <button type="button" className="signin__ghost" onClick={next} disabled={busy}>{t('auth.pushMissing')}</button>
          </>
        )}

        {s && s.channel !== 'push' && (
          <>
            <div className="signin__head">
              <span className={`signin__badge${s.channel === 'sms' ? ' signin__badge--sms' : ''}`}>
                <IonIcon icon={s.channel === 'sms' ? chatbubbleEllipsesOutline : callOutline} />
              </span>
              <div>
                <h2 className="signin__title">{t(s.channel === 'sms' ? 'auth.smsTitle' : 'auth.flashTitle')}</h2>
                <p className="signin__text">{s.channel === 'sms' ? t('auth.smsSent', { phone: shown }) : t('auth.flashText', { n })}</p>
              </div>
            </div>

            {s.channel === 'flash_call' && (
              <div className="signin__incoming" aria-hidden>
                <span className="signin__incoming-av"><IonIcon icon={callOutline} /></span>
                <div>
                  <small>{t('auth.flashIncoming')}</small>
                  <b>+7 ••• •••-<em>{'•'.repeat(n)}</em></b>
                </div>
              </div>
            )}

            <div className={`signin__cells${wrong ? ' signin__cells--err' : ''}`}>
              {Array.from({ length: n }, (_, i) => (
                <span key={i} className={i < code.length ? 'on' : i === code.length && !wrong ? 'cur' : ''}>{code[i] ?? ''}</span>
              ))}
              {presented && <NumInput
                key={`${s.requestId}-${s.channel}`}
                className="signin__input"
                aria-label={t(s.channel === 'sms' ? 'auth.padSms' : 'auth.padCall')}
                value={code}
                onChange={typed}
                onEnter={() => submit()}
                code={n}
                label={t(s.channel === 'sms' ? 'auth.padSms' : 'auth.padCall')}
                enterLabel={t('auth.signIn')}
                enterDisabled={code.length < n || busy}
                autoFocus
                pinned
              />}
            </div>

            {wrong && s.attemptsLeft != null && (
              <div className="signin__error">{s.attemptsLeft > 0 ? t('auth.codeWrong', { n: s.attemptsLeft }) : t('auth.codeLocked')}</div>
            )}
            {AUTH_MODE === 'stub' && (
              <div className="signin__hint">{t('auth.stubCode', { code: s.channel === 'sms' ? STUB_SMS_CODE : STUB_CALL_CODE })}</div>
            )}

            <div className="signin__row">
              {resend || <span />}
              <button type="button" className="signin__change" onClick={() => finish('')}>{t('auth.changePhone')}</button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
};

export default SignInSheet;
