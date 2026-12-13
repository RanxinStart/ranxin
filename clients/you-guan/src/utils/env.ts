declare global {
  interface ImportMeta {
    readonly env: {
      readonly BASE_URL: string;
      readonly DEV: boolean;
      readonly MODE: string;
      readonly PROD: boolean;
      readonly SSR: boolean;
      //   readonly VITE_APP_TITLE: string;
      //   readonly VITE_API_BASE_URL: string;
      //   readonly VITE_APP_VERSION: string;
      //   readonly VITE_NODE_ENV: string;
    };
  }
}

const env = import.meta.env;
export const isDev = env.DEV;
export const isProd = env.PROD;
