import { CognitoAuthProvider, useCognitoAuth, type AuthStatus } from '@chrisbridewell/auth';
import { useMemo, type ReactNode } from 'react';
import { clearBoardCache } from '../api/boardCache.js';
import { getConfig } from '../config.js';
import { unregisterPhone } from '../push.js';

interface AuthValue {
  status: AuthStatus;
  sub: string | null;
  /** The ID token, sent as the API's bearer token — see api/src/auth.ts. */
  bearerToken: string | null;
  signOut: () => Promise<void>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { userPoolId, userPoolClientId } = getConfig();
  return <CognitoAuthProvider config={{ userPoolId, userPoolClientId }}>{children}</CognitoAuthProvider>;
}

export function useAuth(): AuthValue {
  const auth = useCognitoAuth();
  return useMemo(
    () => ({
      status: auth.status,
      sub: auth.session?.sub ?? null,
      bearerToken: auth.session?.idToken ?? null,
      signOut: async () => {
        clearBoardCache();
        const idToken = auth.session?.idToken;
        if (idToken !== undefined) await unregisterPhone(idToken).catch(() => undefined);
        await auth.signOut();
      },
    }),
    [auth],
  );
}
