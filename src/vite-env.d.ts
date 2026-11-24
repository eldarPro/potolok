/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_IMAGE_EDIT_PROXY_URL?: string;
  readonly VITE_AUTH_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
