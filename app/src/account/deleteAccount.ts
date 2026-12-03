import type { AuthSession } from '@chrisbridewell/auth';
import { clearBoardCache } from '../api/boardCache.js';
import { ApiError, apiFetch } from '../api/client.js';
import { unregisterPhone } from '../push.js';

// The API waits on deletion across every app on the shared sign-in, up to about 30 seconds.
const ACCOUNT_DELETION_TIMEOUT_MS = 35_000;
const FALLBACK_MESSAGE = "Your account couldn't be deleted right now. Try again in a few minutes.";

/** Does the same local cleanup as signing out, then asks the API to delete the account. */
export async function deleteAccount(session: AuthSession): Promise<void> {
  await unregisterPhone(session.idToken).catch(() => undefined);
  clearBoardCache();
  try {
    await apiFetch<void>('/v1/account', session.idToken, { method: 'DELETE' }, ACCOUNT_DELETION_TIMEOUT_MS);
  } catch (err) {
    const fromApi = err instanceof ApiError && err.code !== 'request_failed';
    throw new Error(fromApi ? err.message : FALLBACK_MESSAGE);
  }
}
