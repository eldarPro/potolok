import React, { useEffect, useState } from 'react';
import './Flag.css';

// Square country flags (flag-icons, 1x1). Each one is its own small asset,
// loaded when first shown and bundled with the app, so it works offline.
const loaders = import.meta.glob<string>('../../node_modules/flag-icons/flags/1x1/*.svg', { query: '?url', import: 'default' });
const byIso = new Map(Object.entries(loaders).map(([path, load]) => [path.slice(-6, -4), load]));
const cache = new Map<string, string>();

const Flag: React.FC<{ iso: string; size?: number; className?: string }> = ({ iso, size = 24, className }) => {
  const key = iso.toLowerCase();
  const [src, setSrc] = useState(() => cache.get(key));

  useEffect(() => {
    const hit = cache.get(key);
    if (hit) { setSrc(hit); return; }
    let alive = true;
    byIso.get(key)?.().then(url => { cache.set(key, url); if (alive) setSrc(url); });
    return () => { alive = false; };
  }, [key]);

  const style = { width: size, height: size, borderRadius: Math.round(size * 0.28) };
  return src
    ? <img className={`flag ${className ?? ''}`} src={src} alt={iso} style={style} draggable={false} />
    : <span className={`flag flag--empty ${className ?? ''}`} style={style} />;
};

export default Flag;
