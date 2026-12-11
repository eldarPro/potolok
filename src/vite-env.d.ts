/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_IMAGE_EDIT_PROXY_URL?: string;
  readonly VITE_AUTH_URL?: string;
  /** Yandex Maps JavaScript API key (developer.tech.yandex.ru); without it the address map is off */
  readonly VITE_YMAPS_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
