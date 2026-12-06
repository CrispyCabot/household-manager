import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import {
  ClockSchema,
  IdSchema,
  MeResponseSchema,
  NotificationChannelSchema,
  PushTokenSchema,
  QuietHoursSchema,
  ThemeSchema,
} from '@hhm/shared';
import { type AuthedEnv, requireUser } from '../auth.js';
import { claimInvites } from '../db/invites.js';
import { listHouseholdsForUser } from '../db/households.js';
import { setClock, setLastHousehold, setNotifyVia, setQuietHours, setTheme, upsertProfile } from '../db/profiles.js';
import { removePushToken, savePushToken } from '../db/pushTokens.js';

export interface MeDb {
  claimInvites: typeof claimInvites;
  listHouseholdsForUser: typeof listHouseholdsForUser;
  upsertProfile: typeof upsertProfile;
  setLastHousehold: typeof setLastHousehold;
  setTheme: typeof setTheme;
  setNotifyVia: typeof setNotifyVia;
  setClock: typeof setClock;
  setQuietHours: typeof setQuietHours;
  savePushToken: typeof savePushToken;
  removePushToken: typeof removePushToken;
}

export const defaultMeDb: MeDb = {
  claimInvites,
  listHouseholdsForUser,
  upsertProfile,
  setLastHousehold,
  setTheme,
  setNotifyVia,
  setClock,
  setQuietHours,
  savePushToken,
  removePushToken,
};

const getMeRoute = createRoute({
  method: 'get',
  path: '/v1/me',
  security: [{ Bearer: [] }],
  responses: {
    200: { content: { 'application/json': { schema: MeResponseSchema } }, description: 'The caller, their households, and their last-visited one' },
  },
});

const putLastHouseholdRoute = createRoute({
  method: 'put',
  path: '/v1/me/last-household',
  security: [{ Bearer: [] }],
  request: { body: { content: { 'application/json': { schema: z.object({ householdId: IdSchema }) } } } },
  responses: { 204: { description: 'Remembered' } },
});

const putThemeRoute = createRoute({
  method: 'put',
  path: '/v1/me/theme',
  security: [{ Bearer: [] }],
  request: { body: { content: { 'application/json': { schema: z.object({ theme: ThemeSchema.nullable() }) } } } },
  responses: { 204: { description: 'Saved' } },
});

const putNotificationsRoute = createRoute({
  method: 'put',
  path: '/v1/me/notifications',
  security: [{ Bearer: [] }],
  request: { body: { content: { 'application/json': { schema: z.object({ via: NotificationChannelSchema }) } } } },
  responses: { 204: { description: 'Saved' } },
});

const putClockRoute = createRoute({
  method: 'put',
  path: '/v1/me/clock',
  security: [{ Bearer: [] }],
  request: { body: { content: { 'application/json': { schema: z.object({ clock: ClockSchema }) } } } },
  responses: { 204: { description: 'Saved' } },
});

const putQuietHoursRoute = createRoute({
  method: 'put',
  path: '/v1/me/quiet-hours',
  security: [{ Bearer: [] }],
  request: { body: { content: { 'application/json': { schema: z.object({ quietHours: QuietHoursSchema }) } } } },
  responses: { 204: { description: 'Saved' } },
});

const pushTokenBody = { content: { 'application/json': { schema: z.object({ token: PushTokenSchema }) } } };
const registerPushTokenBody = {
  content: { 'application/json': { schema: z.object({ token: PushTokenSchema, actionButtons: z.boolean().optional() }) } },
};

const putPushTokenRoute = createRoute({
  method: 'put',
  path: '/v1/me/push-token',
  security: [{ Bearer: [] }],
  request: { body: registerPushTokenBody },
  responses: { 204: { description: 'This phone now receives task reminders' } },
});

const deletePushTokenRoute = createRoute({
  method: 'delete',
  path: '/v1/me/push-token',
  security: [{ Bearer: [] }],
  request: { body: pushTokenBody },
  responses: { 204: { description: 'This phone no longer receives task reminders' } },
});

export function registerMeRoutes(app: OpenAPIHono<AuthedEnv>, db: MeDb): void {
  app.openapi(getMeRoute, async (c) => {
    const { sub, email } = requireUser(c);
    // Must run before households are listed — otherwise an invite claimed
    // moments ago would not show up until the NEXT request.
    await db.claimInvites(sub, email);
    const profile = await db.upsertProfile(sub, email);
    const households = await db.listHouseholdsForUser(sub);
    return c.json(
      {
        sub,
        email: profile.email,
        lastHouseholdId: profile.lastHouseholdId,
        theme: profile.theme,
        notifyVia: profile.notifyVia,
        clock: profile.clock,
        quietHours: profile.quietHours,
        households,
      },
      200,
    );
  });

  app.openapi(putLastHouseholdRoute, async (c) => {
    const { sub } = requireUser(c);
    const { householdId } = c.req.valid('json');
    await db.setLastHousehold(sub, householdId);
    return c.body(null, 204);
  });

  app.openapi(putThemeRoute, async (c) => {
    const { sub } = requireUser(c);
    const { theme } = c.req.valid('json');
    await db.setTheme(sub, theme);
    return c.body(null, 204);
  });

  app.openapi(putNotificationsRoute, async (c) => {
    const { sub } = requireUser(c);
    await db.setNotifyVia(sub, c.req.valid('json').via);
    return c.body(null, 204);
  });

  app.openapi(putClockRoute, async (c) => {
    const { sub } = requireUser(c);
    await db.setClock(sub, c.req.valid('json').clock);
    return c.body(null, 204);
  });

  app.openapi(putQuietHoursRoute, async (c) => {
    const { sub } = requireUser(c);
    await db.setQuietHours(sub, c.req.valid('json').quietHours);
    return c.body(null, 204);
  });

  app.openapi(putPushTokenRoute, async (c) => {
    const { sub } = requireUser(c);
    const { token, actionButtons } = c.req.valid('json');
    await db.savePushToken(sub, token, new Date().toISOString(), actionButtons ?? false);
    return c.body(null, 204);
  });

  app.openapi(deletePushTokenRoute, async (c) => {
    const { sub } = requireUser(c);
    await db.removePushToken(sub, c.req.valid('json').token);
    return c.body(null, 204);
  });
}
