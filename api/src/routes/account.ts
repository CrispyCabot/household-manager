import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { requestAccountDeletion } from '../account/requestAccountDeletion.js';
import { type AuthedEnv, requireUser } from '../auth.js';
import { ApiError } from '../errors.js';
import type { AccountDb } from './AccountDb.js';

export const defaultAccountDb: AccountDb = { requestAccountDeletion };

export const ACCOUNT_DELETION_FAILED_MESSAGE =
  "Your account couldn't be deleted right now. Nothing was removed from your sign-in; try again in a few minutes.";

const deleteAccountRoute = createRoute({
  method: 'delete',
  path: '/v1/account',
  security: [{ Bearer: [] }],
  responses: {
    204: { description: 'The account and its data are deleted from every app on the shared sign-in' },
    403: { description: 'Connector tokens cannot delete accounts' },
    503: { description: 'Deletion failed; the sign-in still exists and the request can be retried' },
  },
});

export function registerAccountRoutes(app: OpenAPIHono<AuthedEnv>, db: AccountDb): void {
  app.openapi(deleteAccountRoute, async (c) => {
    const { sub, viaConnector } = requireUser(c);
    if (viaConnector) throw new ApiError(403, 'forbidden', 'Delete your account from the app, not through a connector');
    let deleted = false;
    try {
      const result = await db.requestAccountDeletion(sub);
      deleted = result.deleted;
      if (!deleted) console.error(JSON.stringify({ msg: 'account deletion incomplete', sub, failed: result.failed }));
    } catch (err) {
      console.error(`account deletion failed for ${sub}`, err);
    }
    if (!deleted) throw new ApiError(503, 'account_deletion_failed', ACCOUNT_DELETION_FAILED_MESSAGE);
    return c.body(null, 204);
  });
}
