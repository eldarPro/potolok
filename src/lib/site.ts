/** The public site: legal texts, contacts. Legal texts exist only in Russian; the rest is translated. */
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/+$/, '') || 'https://roomline.pro';

/** The site's language prefix: Russian at the root, others under /<code> */
const prefix = (lang: string) => (lang === 'ru' ? '' : '/' + lang);

export const siteLinks = (lang: string) => ({
  privacy: `${SITE_URL}/privacy/`,
  offer: `${SITE_URL}/offer/`,
  contacts: `${SITE_URL}${prefix(lang)}/contacts/`,
  home: `${SITE_URL}${prefix(lang)}/`,
});

/** «roomline.pro» — the address as people type it */
export const siteHost = SITE_URL.replace(/^https?:\/\//, '');
