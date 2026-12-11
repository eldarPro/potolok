import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon, useIonRouter } from '@ionic/react';
import { addOutline, caretDownOutline, mapOutline, peopleOutline } from 'ionicons/icons';
import { GeoPoint, Project } from '../types';
import { createProject, loadProjects, upsertProject } from '../lib/storage';
import { ACCESS_FIELDS, AccessField, findByPhone, parseCoords, projectTitle } from '../lib/clientContact';
import { canPickContact, pickContact } from '../lib/clientPickers';
import MapPickSheet from './MapPickSheet';
import { Country, applyMask, countryByIso, defaultCountryIso, formatIntl, isValidLocal, parsePhone, phoneFieldInput, placeholder } from '../lib/phone';
import { useT } from '../lib/i18n';
import ActionButton from './ActionButton';
import CountrySheet from './CountrySheet';
import Flag from './Flag';
import BottomSheet from './BottomSheet';
import './Field.css';
import './ClientSheet.css';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Edit this project's client; without it the sheet creates a new project */
  project?: Project;
  onSaved?: (p: Project) => void;
  /** Create mode: hand the new (unsaved) project to the caller instead of saving it and opening it */
  onCreate?: (p: Project) => void;
  /** Create mode: the same phone already has a project — the caller's action instead of «Открыть» */
  twinAction?: { label: string; onClick: (twin: Project) => void };
  /** Extra fields of the caller, above the button */
  children?: React.ReactNode;
  submitLabel?: string;
}

type Access = Record<AccessField, string>;
const NO_ACCESS: Access = { entrance: '', floor: '', intercom: '' };

/**
 * Client of a project as a bottom sheet: phone first (from contacts too), name, address
 * (from GPS too), then how the crew gets in. Only the phone is required: it is how the
 * master and the crew reach the client, and how a returning client is recognised.
 */
const ClientSheet: React.FC<Props> = ({ isOpen, onClose, project, onSaved, onCreate, twinAction, children, submitLabel }) => {
  const { t, lang } = useT();
  const router = useIonRouter();
  const homeCountry = useMemo(() => countryByIso(defaultCountryIso(navigator.languages ?? [], lang)), [lang]);

  const [country, setCountry] = useState<Country>(homeCountry);
  const [local, setLocal] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [access, setAccess] = useState<Access>(NO_ACCESS);
  const [notes, setNotes] = useState('');
  const [more, setMore] = useState(false);
  const [geo, setGeo] = useState<GeoPoint | undefined>(undefined);
  const [mapOpen, setMapOpen] = useState(false);
  const [hint, setHint] = useState('');
  const [others, setOthers] = useState<Project[]>([]);
  const [phoneError, setPhoneError] = useState('');
  const [countriesOpen, setCountriesOpen] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const p = parsePhone(project?.phone ?? '', homeCountry.iso);
    setCountry(project?.phone ? p.country : homeCountry);
    setLocal(project?.phone ? p.local : '');
    setName(project?.clientName ?? '');
    setAddress(project?.address ?? '');
    setGeo(project?.geo);
    const acc = { entrance: project?.entrance ?? '', floor: project?.floor ?? '', intercom: project?.intercom ?? '' };
    setAccess(acc);
    setNotes(project?.notes ?? '');
    setMore(!!project && (ACCESS_FIELDS.some(f => acc[f]) || !!project.notes));
    setHint('');
    setPhoneError('');
    setOthers(loadProjects().filter(x => x.id !== project?.id));
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const phone = local ? formatIntl(country, local) : '';
  // only while creating: an edited project already belongs to its client, and «Открыть» would drop the edits
  const twin = useMemo(() => (project ? null : findByPhone(others, phone)), [project, others, phone]);

  const fromContacts = async () => {
    try {
      const c = await pickContact();
      if (!c) return;
      const p = parsePhone(c.phone, country.iso);
      setCountry(p.country);
      setLocal(p.local);
      setPhoneError('');
      if (!name.trim() && c.name) setName(c.name);
    } catch (e) {
      // closing the picker is silent; a refused permission is not
      if (/permission|denied/i.test(String((e as Error)?.message ?? e))) setPhoneError(t('np.contactsDenied'));
      else console.warn('contact pick failed', e);
    }
  };

  const pickedOnMap = (text: string, point: GeoPoint) => {
    setAddress(text);
    setGeo(point);
    // no keyboard here: the flat number, if needed, is a tap in the field away
    setHint(parseCoords(text) ? t('np.geoCoords') : t('np.addFlat'));
  };

  const fields = {
    clientName: name.trim(), phone, address: address.trim(), notes: notes.trim(),
    // the point goes with the address: none once the address is cleared
    geo: address.trim() ? geo : undefined,
    ...Object.fromEntries(ACCESS_FIELDS.map(f => [f, access[f].trim()])) as Access,
  };

  const save = () => {
    if (!isValidLocal(local, country)) {
      setPhoneError(t(local ? 'np.phoneInvalid' : 'np.phoneRequired'));
      phoneRef.current?.focus();
      return;
    }
    if (project) {
      const updated = { ...project, ...fields, updatedAt: new Date().toISOString() };
      upsertProject(updated);
      onSaved?.(updated);
      onClose();
      return;
    }
    const created = createProject(fields);
    if (onCreate) { onCreate(created); return; }
    upsertProject(created);
    onClose();
    router.push(`/project/${created.id}`);
  };

  const openTwin = () => {
    if (!twin) return;
    if (twinAction) { twinAction.onClick(twin); return; }
    onClose();
    router.push(`/project/${twin.id}`);
  };

  const pickCountry = (c: Country) => {
    setCountry(c);
    setLocal('');
    setPhoneError('');
    setCountriesOpen(false);
    setTimeout(() => phoneRef.current?.focus(), 300);
  };

  const next = (ref: React.RefObject<HTMLInputElement | null>) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); ref.current?.focus(); }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      onDidPresent={() => { if (!project) phoneRef.current?.focus(); }}
      className="client-sheet"
    >
      <div className="sheet__content client-sheet__content">
        <div className="sheet__title">{t(project ? 'np.editTitle' : 'np.title')}</div>
        {!project && <div className="sheet__sub">{t('np.phoneOnly')}</div>}

        {/* not a <label>: it would hand taps on empty space to the country button */}
        <div className={`client-field${phoneError ? ' client-field--err' : ''}`} onClick={e => { if (e.target === e.currentTarget) phoneRef.current?.focus(); }}>
          <span className="client-field__body">
            <span className="client-field__label">{t('np.phone')} *</span>
            <span className="client-field__row">
              <button type="button" className="client-field__country" onClick={() => setCountriesOpen(true)} aria-label={t('phone.country')}>
                <Flag iso={country.iso} size={18} />
                <span>+{country.code}</span>
                <IonIcon icon={caretDownOutline} />
              </button>
              <input
                ref={phoneRef}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                enterKeyHint="next"
                className="client-field__input"
                placeholder={placeholder(country)}
                value={applyMask(local, country)}
                onChange={e => {
                  const r = phoneFieldInput(country, e.target.value);
                  setCountry(r.country);
                  setLocal(r.local);
                  setPhoneError('');
                }}
                onKeyDown={next(nameRef)}
              />
            </span>
          </span>
          {canPickContact() && (
            <button type="button" className="client-field__act" onClick={fromContacts}>
              <IonIcon icon={peopleOutline} />{t('np.contacts')}
            </button>
          )}
        </div>
        {phoneError && <div className="client-sheet__error">{phoneError}</div>}

        {twin && (
          <div className="client-sheet__twin">
            <div>
              <b>{t('np.twin', { name: projectTitle(twin) || t('proj.noName') })}</b>
              {twin.address && twin.address !== projectTitle(twin) && <span>{twin.address}</span>}
            </div>
            <button type="button" onClick={openTwin}>{twinAction?.label ?? t('np.open')}</button>
          </div>
        )}

        <label className="client-field">
          <span className="client-field__body">
            <span className="client-field__label">{t('np.name')}</span>
            <input
              ref={nameRef}
              className="client-field__input"
              autoCapitalize="words"
              autoComplete="off"
              enterKeyHint="next"
              placeholder={t('np.namePH')}
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={next(addressRef)}
            />
          </span>
        </label>

        <label className="client-field">
          <span className="client-field__body">
            <span className="client-field__label">{t('np.address')}</span>
            <input
              ref={addressRef}
              className="client-field__input"
              autoComplete="off"
              enterKeyHint="done"
              placeholder={t('np.addressPH')}
              value={address}
              onChange={e => { setAddress(e.target.value); setHint(''); if (!e.target.value.trim()) setGeo(undefined); }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            />
          </span>
          <button type="button" className={`client-field__act${geo ? ' client-field__act--on' : ''}`} onClick={() => setMapOpen(true)}>
            <IonIcon icon={mapOutline} />{t('np.map')}
          </button>
        </label>
        {hint && <div className="client-sheet__hint">{hint}</div>}

        {more ? (
          <>
            <div className="client-sheet__section">{t('np.forCrew')}</div>
            <div className="client-sheet__access">
              {ACCESS_FIELDS.map(f => (
                <label key={f} className="client-field client-field--small">
                  <span className="client-field__body">
                    <span className="client-field__label">{t(`np.${f}`)}</span>
                    <input
                      className="client-field__input"
                      inputMode={f === 'intercom' ? 'text' : 'numeric'}
                      autoComplete="off"
                      value={access[f]}
                      onChange={e => setAccess(a => ({ ...a, [f]: e.target.value }))}
                    />
                  </span>
                </label>
              ))}
            </div>
            <textarea
              className="client-sheet__notes"
              rows={2}
              placeholder={t('np.notesPH')}
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </>
        ) : (
          <button type="button" className="client-sheet__more" onClick={() => setMore(true)}>
            <IonIcon icon={addOutline} />{t('np.more')}
          </button>
        )}

        {children}

        <ActionButton solid onClick={save}>{submitLabel ?? t(project ? 'common.save' : 'np.create')}</ActionButton>
      </div>
      <MapPickSheet isOpen={mapOpen} geo={geo} address={address} onPick={pickedOnMap} onClose={() => setMapOpen(false)} />
      <CountrySheet isOpen={countriesOpen} current={country} onPick={pickCountry} onClose={() => setCountriesOpen(false)} />
    </BottomSheet>
  );
};

export default ClientSheet;
