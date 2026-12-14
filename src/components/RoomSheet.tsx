import React, { useRef, useState } from 'react';
import { useUnits } from '../lib/useUnits';
import { useMoney } from '../lib/money';
import { IonIcon } from '@ionic/react';
import {
  layersOutline, reorderThreeOutline, bulbOutline, buildOutline, briefcaseOutline, albumsOutline,
  checkmarkCircle, alertCircle, addOutline, chevronForwardOutline,
} from 'ionicons/icons';
import { ProjectPricing, Room } from '../types';
import { countRealCorners } from '../lib/geometry';
import { calcRoomClientPrice } from '../lib/pricing';
import { useT } from '../lib/i18n';
import './RoomSheet.css';


export type SheetSection = 'diagonals' | 'fabric' | 'profile' | 'lighting' | 'niche' | 'accessories' | 'services';

// ok — filled in; need — required and still missing; add — optional and empty;
// none — nothing to do here (e.g. diagonals of a triangle)
type Status = 'ok' | 'need' | 'add' | 'none';

interface Row {
  section: SheetSection;
  icon: string;
  color: string;
  title: string;
  short: string;
  sub: string;
  status: Status;
}

const EXPANDED_KEY = 'room_sheet_expanded';
const SWIPE_PX = 25;

const readExpanded = () => {
  try { return localStorage.getItem(EXPANDED_KEY) === '1'; } catch { return false; }
};

interface Props {
  wideLayout?: boolean;
  room: Room;
  /** the project's prices, so the room total matches the estimate */
  pricing?: ProjectPricing;
  onOpenSection: (section: SheetSection) => void;
  onOpenEstimate: () => void;
  /** the section open in the panel above — the bar then only switches sections */
  active?: SheetSection | null;
}

// The room total is plain text that opens this room in the project estimate
const totalButtonStyle: React.CSSProperties = {
  flexShrink: 0, border: 'none', background: 'none', color: '#fff', padding: '4px 0',
  display: 'flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.2, cursor: 'pointer',
};

const RoomSheet: React.FC<Props> = ({ room, pricing, onOpenSection, onOpenEstimate, active = null, wideLayout = false }) => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const [expanded, setExpandedState] = useState(readExpanded);
  const touchY = useRef<number | null>(null);

  const setExpanded = (v: boolean) => {
    setExpandedState(v);
    try { localStorage.setItem(EXPANDED_KEY, v ? '1' : '0'); } catch { /* storage unavailable */ }
  };

  const drawn = room.areaSqm > 0;
  const pts = room.points;

  // ── Profiles ──
  const segs = room.profileSegments ?? [];
  const wallsWithoutProfile = drawn ? pts.filter((_, i) => !segs.some(s => s.edgeIndex === i)).length : 0;
  const profileLen = segs.reduce((s, seg) => s + seg.lengthM, 0);

  const lightingCount = (room.lighting ?? []).length;
  const nicheCount = (room.selectedNiches ?? []).reduce((s, n) => s + (n.kind === 'count' ? n.quantity : 1), 0);
  const accCount = (room.selectedAccessories ?? []).length;
  const svcCount = (room.selectedServices ?? []).length;

  const rows: Row[] = [
    {
      section: 'fabric', icon: layersOutline, color: '#1E88E5',
      title: t('mat.tabFabric'), short: t('mat.tabFabric'),
      sub: room.fabric ? room.fabric.title : t('rs.notSelected'),
      // nothing to check before there is a ceiling to cover
      status: !drawn ? 'none' : room.fabric ? 'ok' : 'need',
    },
    {
      section: 'profile', icon: reorderThreeOutline, color: '#8E24AA',
      title: t('sec.profile'), short: t('mat.tabProfile'),
      sub: !drawn ? '—'
        : segs.length === 0 ? t('rs.notSelected')
        : wallsWithoutProfile > 0 ? t('rs.noProfileWalls', { n: wallsWithoutProfile })
        : t('rs.walls', { n: segs.length, m: u.qty(profileLen) }),
      status: !drawn ? 'none' : wallsWithoutProfile > 0 ? 'need' : 'ok',
    },
    {
      section: 'lighting', icon: bulbOutline, color: '#F9A825',
      title: t('sec.lighting'), short: t('mat.tabLight'),
      sub: lightingCount ? t('rs.pcs', { n: lightingCount }) : t('rs.notAdded'),
      status: lightingCount ? 'ok' : 'add',
    },
    {
      section: 'niche', icon: albumsOutline, color: '#00838F',
      title: t('sec.niches'), short: t('mat.tabNiche'),
      sub: nicheCount ? t('rs.pcs', { n: nicheCount }) : t('rs.notAdded'),
      status: nicheCount ? 'ok' : 'add',
    },
    {
      section: 'accessories', icon: buildOutline, color: '#2E7D32',
      title: t('sec.accessories'), short: t('mat.tabAccess'),
      sub: accCount ? t('rs.positions', { n: accCount }) : t('rs.notAdded'),
      status: accCount ? 'ok' : 'add',
    },
    {
      section: 'services', icon: briefcaseOutline, color: '#C62828',
      title: t('sec.services'), short: t('mat.tabServices'),
      sub: svcCount ? t('rs.positions', { n: svcCount }) : t('rs.notAdded'),
      status: svcCount ? 'ok' : 'add',
    },
  ];

  const missing = rows.filter(r => r.status === 'need').map(r => r.title.toLowerCase());
  const total = calcRoomClientPrice(room, pricing);
  const totalText = `≈ ${money.fmt(total)}`;

  // Nothing to say once everything required is chosen
  const hint = !drawn
    ? { text: t('rs.drawFirst'), color: 'rgba(255,255,255,0.45)' }
    : missing.length > 0
      ? { text: t('rs.left', { list: missing.join(', ') }), color: '#ff6b66' }
      : null;

  // Swipe up/down on the grab area toggles the sheet; a plain tap toggles too.
  const grabHandlers = {
    onTouchStart: (e: React.TouchEvent) => { touchY.current = e.touches[0].clientY; },
    onTouchEnd: (e: React.TouchEvent) => {
      if (touchY.current == null) return;
      const dy = e.changedTouches[0].clientY - touchY.current;
      touchY.current = null;
      if (dy < -SWIPE_PX) setExpanded(true);
      else if (dy > SWIPE_PX) setExpanded(false);
    },
    onClick: () => setExpanded(!expanded),
  };

  const summary = (
    <div {...grabHandlers} style={{ cursor: 'pointer' }}>
      <div style={{ display: 'flex', justifyContent: 'center', padding: '9px 0 3px' }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.2)' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 16px 10px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {drawn && (
            <div style={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>
              {u.area(room.areaSqm)}
              <span style={{ fontSize: 13, fontWeight: 400, color: 'rgba(255,255,255,0.45)' }}>
                {' '}· {u.len(room.perimeterM)} · {t('re.corners')}: {countRealCorners(pts)}
              </span>
            </div>
          )}
          {hint && (
            <div style={{
              fontSize: 12, marginTop: drawn ? 3 : 0, color: hint.color,
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>
              {hint.text}
            </div>
          )}
        </div>
        <button
          onClick={e => { e.stopPropagation(); onOpenEstimate(); }}
          style={totalButtonStyle}
        >
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>{t('rs.total')}</span>
          <span style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 2 }}>
            {totalText}
            <IonIcon icon={chevronForwardOutline} style={{ fontSize: 14, color: 'rgba(255,255,255,0.35)' }} />
          </span>
        </button>
      </div>
    </div>
  );

  if (wideLayout) return <div className="room-sheet-wide">
    <div className="room-sheet-wide__sections">
      {rows.map(r => <button
        key={r.section}
        className={`room-sheet-wide__section${r.section === active ? ' room-sheet-wide__section--active' : ''}`}
        onClick={() => onOpenSection(r.section)}
        aria-pressed={r.section === active}
        aria-label={r.title}
        title={`${r.title}: ${r.sub}`}
        style={{ '--section-color': r.color } as React.CSSProperties}
      >
        <span className="room-sheet-wide__icon">
          <IonIcon icon={r.icon} />
          {(r.status === 'ok' || r.status === 'need') && <IonIcon
            icon={r.status === 'ok' ? checkmarkCircle : alertCircle}
            className={`room-sheet-wide__status room-sheet-wide__status--${r.status}`} />}
        </span>
        <b>{r.short}</b>
      </button>)}
    </div>
    <div className="room-sheet-wide__total">
      <span>{u.area(room.areaSqm)} · {u.len(room.perimeterM)}</span>
      <button onClick={onOpenEstimate} style={totalButtonStyle}>
        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>{t('rs.total')}</span>
        <strong>{totalText} ›</strong>
      </button>
    </div>
  </div>;

  return (
    <>
      {/* ── Collapsed: summary + one icon per section ── */}
      <div style={{
        position: 'relative', zIndex: 2, flexShrink: 0,
        marginTop: active ? 0 : -18,
        background: '#16182a',
        borderRadius: active ? 0 : '20px 20px 0 0',
        boxShadow: active ? undefined : '0 -8px 30px rgba(0,0,0,0.5)',
        paddingBottom: active ? 'max(10px, env(safe-area-inset-bottom, 10px))' : 'max(14px, env(safe-area-inset-bottom, 14px))',
      }}>
        {!active && summary}
        <div style={{ display: 'flex', padding: '0 6px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          {rows.map(r => (
            <button
              key={r.section}
              onClick={() => onOpenSection(r.section)}
              style={{
                flex: 1, minWidth: 0, position: 'relative',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                padding: '10px 0 0', border: 'none', background: 'none', cursor: 'pointer',
              }}
            >
              <div style={{
                width: 40, height: 40, borderRadius: 12,
                background: r.section === active ? r.color : `${r.color}26`,
                color: r.section === active ? '#16182a' : r.color,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: r.status === 'need' ? '0 0 0 1.5px #ff6b66' : undefined,
              }}>
                <IonIcon icon={r.icon} style={{ fontSize: 21, display: 'block' }} />
              </div>
              <StatusDot status={r.status} />
              <span style={{
                fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap',
                maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis',
                color: r.section === active ? '#fff'
                  : r.status === 'ok' || r.status === 'need' ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.4)',
              }}>
                {r.short}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Expanded: full list over the drawing ── */}
      {expanded && !active && (
        <div
          onClick={() => setExpanded(false)}
          style={{ position: 'absolute', inset: 0, zIndex: 3, background: 'rgba(0,0,0,0.45)' }}
        />
      )}
      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 4,
        maxHeight: '85%', overflowY: 'auto',
        background: '#16182a',
        borderRadius: '20px 20px 0 0',
        boxShadow: '0 -8px 30px rgba(0,0,0,0.5)',
        transform: expanded && !active ? 'translateY(0)' : 'translateY(105%)',
        transition: 'transform 0.25s ease',
        pointerEvents: expanded && !active ? 'auto' : 'none',
        paddingBottom: 'max(14px, env(safe-area-inset-bottom, 14px))',
      }}>
        {summary}
        {rows.map(r => (
          <button
            key={r.section}
            onClick={() => { setExpanded(false); onOpenSection(r.section); }}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%',
              padding: '9px 16px', border: 'none', cursor: 'pointer', textAlign: 'left',
              background: 'none', borderTop: '1px solid rgba(255,255,255,0.05)',
            }}
          >
            <div style={{
              width: 36, height: 36, borderRadius: 10, flexShrink: 0,
              background: `${r.color}26`, color: r.color,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <IonIcon icon={r.icon} style={{ fontSize: 20, display: 'block' }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{r.title}</div>
              <div style={{
                fontSize: 12, marginTop: 2, color: 'rgba(255,255,255,0.45)',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                {r.sub}
              </div>
            </div>
            {r.status === 'ok' && (
              <IonIcon icon={checkmarkCircle} style={{ fontSize: 20, color: '#2dd36f', flexShrink: 0 }} />
            )}
            {r.status === 'need' && (
              <span style={{
                flexShrink: 0, fontSize: 12, fontWeight: 700, color: '#ff6b66',
                background: 'rgba(229,57,53,0.14)', borderRadius: 999, padding: '4px 10px',
              }}>
                {t('rs.choose')}
              </span>
            )}
            {r.status === 'add' && (
              <div style={{
                width: 28, height: 28, borderRadius: 8, flexShrink: 0,
                background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.6)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <IonIcon icon={addOutline} style={{ fontSize: 18 }} />
              </div>
            )}
            <IonIcon icon={chevronForwardOutline} style={{ fontSize: 16, color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
          </button>
        ))}
      </div>
    </>
  );
};

const StatusDot: React.FC<{ status: Status }> = ({ status }) => {
  if (status !== 'ok' && status !== 'need') return null;
  return (
    <IonIcon
      icon={status === 'ok' ? checkmarkCircle : alertCircle}
      style={{
        position: 'absolute', top: 5, left: '50%', marginLeft: 11,
        fontSize: 16, borderRadius: '50%', background: '#16182a',
        color: status === 'ok' ? '#2dd36f' : '#ff6b66',
      }}
    />
  );
};

export default RoomSheet;
