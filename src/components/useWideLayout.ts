import { useSyncExternalStore } from 'react';

const query = '(min-width: 900px) and (min-height: 560px)';
const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

export const useWideLayout = () => useSyncExternalStore(
  subscribe,
  () => window.matchMedia(query).matches,
  () => false,
);
