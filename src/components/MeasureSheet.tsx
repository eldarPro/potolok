import React from 'react';

// Dark bottom sheet the measure dialogs (manual sizes, laser meter) open in, and the bits they share

const ACCENT = '#1E88E5';

export const MeasureSheet: React.FC<{
  onClose: () => void;
  /** keeps room below for the number pad, so the field being typed stays in view */
  reserveNumPad?: boolean;
  children: React.ReactNode;
}> = ({ onClose, reserveNumPad, children }) => (
  <div className="measure-overlay" style={{ position: 'fixed', inset: 0, zIndex: 9100, display: 'flex', alignItems: 'flex-end' }}>
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} />
    <div className={`measure-sheet${reserveNumPad ? ' numpad-reserve' : ''}`} style={{
      position: 'relative', zIndex: 1, width: '100%',
      background: '#16182a',
      borderRadius: '20px 20px 0 0',
      boxShadow: '0 -8px 40px rgba(0,0,0,0.7)',
      paddingBottom: 'max(20px, env(safe-area-inset-bottom, 20px))',
      maxHeight: '92vh', overflowY: 'auto',
    }}>
      <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 2px' }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.2)' }} />
      </div>
      {children}
    </div>
  </div>
);

export const Label: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: 0.6, ...style }}>
    {children}
  </div>
);

export const BigButton: React.FC<{
  children: React.ReactNode; onClick: () => void; color?: string; disabled?: boolean; style?: React.CSSProperties;
}> = ({ children, onClick, color = ACCENT, disabled, style }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    style={{
      flex: 1, minHeight: 50, borderRadius: 14, padding: '6px 10px',
      background: disabled ? 'rgba(255,255,255,0.08)' : color,
      border: 'none', color: disabled ? 'rgba(255,255,255,0.3)' : '#fff',
      fontSize: 15, fontWeight: 800, cursor: disabled ? 'default' : 'pointer',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.2,
      ...style,
    }}
  >
    {children}
  </button>
);
