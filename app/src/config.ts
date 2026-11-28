export interface AppConfig {
  apiUrl: string;
  userPoolId: string;
  userPoolClientId: string;
}

function required(name: string, value: string | undefined): string {
  if (value === undefined || value === '') {
    throw new Error(
      `Missing ${name}. It is injected at build time from CloudFormation outputs; for local dev copy app/.env.example to app/.env.local and fill it in.`,
    );
  }
  return value;
}

export function loadConfig(): AppConfig {
  const env = import.meta.env;
  return {
    apiUrl: required('VITE_API_URL', env.VITE_API_URL).replace(/\/$/, ''),
    userPoolId: required('VITE_USER_POOL_ID', env.VITE_USER_POOL_ID),
    userPoolClientId: required('VITE_USER_POOL_CLIENT_ID', env.VITE_USER_POOL_CLIENT_ID),
  };
}

let cached: AppConfig | null = null;

/** Resolved lazily — a module-level call would run under vitest's node environment, where `window` does not exist. */
export function getConfig(): AppConfig {
  cached ??= loadConfig();
  return cached;
}
