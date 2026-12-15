/** The public site: legal texts, contacts. Legal texts are in Russian and English, the rest in every app language. */
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/+$/, '') || 'https://roomline.pro';

/** The site's language prefix: Russian at the root, others under /<code> */
const prefix = (lang: string) => (lang === 'ru' ? '' : '/' + lang);
/** Legal texts: Russian at the root, an English translation for every other language */
const legalPrefix = (lang: string) => (lang === 'ru' ? '' : '/en');

export const siteLinks = (lang: string) => ({
  privacy: `${SITE_URL}${legalPrefix(lang)}/privacy/`,
  offer: `${SITE_URL}${legalPrefix(lang)}/offer/`,
  contacts: `${SITE_URL}${prefix(lang)}/contacts/`,
  home: `${SITE_URL}${prefix(lang)}/`,
});

/** «roomline.pro» — the address as people type it */
export const siteHost = SITE_URL.replace(/^https?:\/\//, '');
