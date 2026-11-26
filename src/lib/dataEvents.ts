// Window events about stored data, so cloud sync and open screens can react
// without storage.ts knowing about either.

/** something was saved on this phone */
export const CHANGED_EVENT = 'ceiling-data-changed';
/** cloud sync wrote changes from other devices */
export const APPLIED_EVENT = 'ceiling-sync-applied';

const fire = (name: string) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(name));
};

export const notifyChanged = () => fire(CHANGED_EVENT);
export const notifyApplied = () => fire(APPLIED_EVENT);
