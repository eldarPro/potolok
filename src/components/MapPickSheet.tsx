import React, { useEffect, useRef, useState } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { closeOutline, locateOutline, locationSharp } from 'ionicons/icons';
import { GeoPoint } from '../types';
import { addressAt, currentPosition } from '../lib/clientPickers';
import { parseCoords } from '../lib/clientContact';
import { YMap, Ymaps, fallbackCenter, hasYandexMaps, loadYandexMaps, saveMapCenter, yandexAddressAt } from '../lib/yandexMaps';
import { useT } from '../lib/i18n';
import ActionButton from './ActionButton';
import './MapPickSheet.css';

interface Props {
  isOpen: boolean;
  /** the project's point, or its address when that is coordinates saved offline */
  geo?: GeoPoint;
  address: string;
  onPick: (address: string, geo: GeoPoint) => void;
  onClose: () => void;
}

type Found = { address: string; exact: boolean } | null;

/**
 * Full-screen Yandex map with a pin in the middle: the master moves the map until the pin sits
 * on the house, the address under it is filled in, and the point itself is kept too.
 * Full screen and not a sheet: dragging the map must not drag the sheet down.
 */
const MapPickSheet: React.FC<Props> = ({ isOpen, geo, address, onPick, onClose }) => {
  const { t, lang } = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<YMap | null>(null);
  const apiRef = useRef<Ymaps | null>(null);
  const centerRef = useRef<GeoPoint>(fallbackCenter());
  const seq = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const [found, setFound] = useState<Found>(null);
  const [searching, setSearching] = useState(false);
  const [moving, setMoving] = useState(false);
  const [failed, setFailed] = useState(!hasYandexMaps());
  const [locating, setLocating] = useState(false);
  const [hint, setHint] = useState('');

  // our server first (one geocoder for the whole app), Yandex's own when it gives only coordinates
  const findAddress = async (p: GeoPoint): Promise<{ address: string; exact: boolean }> => {
    const r = await addressAt(p.lat, p.lon);
    if (r.exact || !apiRef.current) return r;
    const line = await yandexAddressAt(apiRef.current, p);
    return line ? { address: line, exact: true } : r;
  };

  // reverse-geocode the point under the pin once the map has stopped
  const lookUp = (p: GeoPoint, delay = 600) => {
    window.clearTimeout(timer.current);
    const id = ++seq.current;
    setSearching(true);
    timer.current = window.setTimeout(async () => {
      const r = await findAddress(p);
      if (id !== seq.current) return;
      setFound(r);
      setSearching(false);
    }, delay);
  };

  const moveTo = (p: GeoPoint, zoom?: number) => {
    centerRef.current = p;
    mapRef.current?.setCenter([p.lat, p.lon], zoom, { duration: 300 });
    lookUp(p, 0);
  };

  const myPlace = async () => {
    setLocating(true);
    setHint('');
    const r = await currentPosition();
    setLocating(false);
    if (!r.ok) { setHint(t(r.reason === 'denied' ? 'np.geoDenied' : 'np.geoFail')); return null; }
    const p = { lat: r.lat, lon: r.lon };
    if (mapRef.current) moveTo(p, 17);
    return p;
  };

  const start = async () => {
    const known = geo ?? parseCoords(address);
    centerRef.current = known ?? fallbackCenter();
    setFound(null);
    setHint('');
    if (!hasYandexMaps()) { setFailed(true); return; }
    try {
      const ymaps = await loadYandexMaps(lang);
      if (!boxRef.current) return;
      apiRef.current = ymaps;
      setFailed(false);
      const c = centerRef.current;
      const map = new ymaps.Map(boxRef.current, { center: [c.lat, c.lon], zoom: known ? 17 : 12, controls: ['zoomControl'] },
        { suppressMapOpenBlock: true, yandexMapDisablePoiInteractivity: true });
      map.events.add('actionbegin', () => setMoving(true));
      map.events.add('actionend', () => {
        setMoving(false);
        const [lat, lon] = map.getCenter();
        centerRef.current = { lat, lon };
        lookUp(centerRef.current);
      });
      mapRef.current = map;
      if (known) lookUp(centerRef.current, 0);
      else myPlace(); // a new project: most likely the master is standing at the address
    } catch (e) {
      console.warn('Yandex Maps not loaded', e);
      setFailed(true);
    }
  };

  const stop = () => {
    window.clearTimeout(timer.current);
    seq.current++;
    mapRef.current?.destroy();
    mapRef.current = null;
    setSearching(false);
    setMoving(false);
  };
  useEffect(() => stop, []);

  const pick = async () => {
    const p = centerRef.current;
    let r = found;
    if (!r || searching) {
      setSearching(true);
      window.clearTimeout(timer.current);
      seq.current++;
      r = await findAddress(p);
      setSearching(false);
    }
    saveMapCenter(p);
    onPick(r.address, p);
    onClose();
  };

  // no map (no key, offline): the old way — the address where the master stands
  const pickHere = async () => {
    const p = await myPlace();
    if (!p) return;
    setSearching(true);
    const r = await findAddress(p);
    setSearching(false);
    saveMapCenter(p);
    onPick(r.address, p);
    onClose();
  };

  return (
    <IonModal isOpen={isOpen} onDidPresent={start} onWillDismiss={stop} onDidDismiss={onClose} className="map-pick">
      <div className="map-pick__page">
        <div className="map-pick__head">
          <button type="button" className="map-pick__close" onClick={onClose} aria-label={t('common.cancel')}>
            <IonIcon icon={closeOutline} />
          </button>
          <div className="map-pick__title">{t('map.title')}</div>
        </div>

        <div className="map-pick__map">
          <div ref={boxRef} className="map-pick__canvas" />
          {failed ? (
            <div className="map-pick__failed">
              <p>{t('map.unavailable')}</p>
            </div>
          ) : (
            <>
              <IonIcon icon={locationSharp} className={`map-pick__pin${moving ? ' map-pick__pin--up' : ''}`} />
              <button type="button" className="map-pick__me" onClick={myPlace} disabled={locating} aria-label={t('map.myPlace')}>
                {locating ? <IonSpinner name="crescent" /> : <IonIcon icon={locateOutline} />}
              </button>
            </>
          )}
        </div>

        <div className="map-pick__panel">
          {failed ? (
            <ActionButton solid onClick={pickHere} disabled={locating || searching}>
              {locating || searching ? <IonSpinner name="crescent" /> : t('map.useHere')}
            </ActionButton>
          ) : (
            <>
              <div className="map-pick__address">
                {moving ? <span className="map-pick__muted">{t('map.hint')}</span>
                  : searching || !found ? <span className="map-pick__muted">{t('map.searching')}</span>
                  : <>
                      <b>{found.address}</b>
                      {!found.exact && <small>{t('map.coordsOnly')}</small>}
                    </>}
              </div>
              <ActionButton solid onClick={pick} disabled={moving}>{t('map.pick')}</ActionButton>
            </>
          )}
          {hint && <div className="map-pick__hint">{hint}</div>}
        </div>
      </div>
    </IonModal>
  );
};

export default MapPickSheet;
