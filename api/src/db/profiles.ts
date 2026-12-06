import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { PROFILE, userPk } from '@hhm/shared';
import { ClockSchema, DEFAULT_QUIET_HOURS, NotificationChannelSchema, QuietHoursSchema, themeOf } from '@hhm/shared';
import type { Clock, NotificationChannel, Profile, QuietHours, Theme } from '@hhm/shared';
import { docClient, tableName } from './client.js';

/**
 * Called on every `GET /me`. Idempotent: `if_not_exists` means an existing
 * `lastHouseholdId` is never clobbered by a routine profile touch.
 */
export async function upsertProfile(sub: string, email: string): Promise<Profile> {
  await docClient().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: userPk(sub), SK: PROFILE },
      // `sub` is a DynamoDB reserved keyword and cannot appear unaliased in
      // an UpdateExpression -- this silently 500'd on every call before
      // being caught.
      UpdateExpression:
        'SET #sub = :sub, email = :email, lastHouseholdId = if_not_exists(lastHouseholdId, :null)',
      ExpressionAttributeNames: { '#sub': 'sub' },
      ExpressionAttributeValues: { ':sub': sub, ':email': email, ':null': null },
    }),
  );
  const result = await docClient().send(
    new GetCommand({ TableName: tableName(), Key: { PK: userPk(sub), SK: PROFILE } }),
  );
  const i = result.Item ?? {};
  return {
    sub: String(i.sub ?? sub),
    email: String(i.email ?? email),
    lastHouseholdId: (i.lastHouseholdId as string | null | undefined) ?? null,
    theme: themeOf(i.theme),
    notifyVia: notifyViaOf(i),
    clock: clockOf(i),
    quietHours: quietHoursOf(i),
  };
}

/** People who signed up before this setting existed keep getting email. */
function notifyViaOf(item: Record<string, unknown>): NotificationChannel {
  return NotificationChannelSchema.catch('email').parse(item.notifyVia);
}

function clockOf(item: Record<string, unknown>): Clock {
  return ClockSchema.catch('12h').parse(item.clock);
}

function quietHoursOf(item: Record<string, unknown>): QuietHours {
  return QuietHoursSchema.catch(DEFAULT_QUIET_HOURS).parse(item.quietHours);
}

export async function getNotifyVia(sub: string): Promise<NotificationChannel> {
  const result = await docClient().send(
    new GetCommand({ TableName: tableName(), Key: { PK: userPk(sub), SK: PROFILE } }),
  );
  return notifyViaOf(result.Item ?? {});
}

export async function setNotifyVia(sub: string, notifyVia: NotificationChannel): Promise<void> {
  await docClient().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: userPk(sub), SK: PROFILE },
      UpdateExpression: 'SET notifyVia = :via',
      ExpressionAttributeValues: { ':via': notifyVia },
    }),
  );
}

export async function getClock(sub: string): Promise<Clock> {
  const result = await docClient().send(
    new GetCommand({ TableName: tableName(), Key: { PK: userPk(sub), SK: PROFILE } }),
  );
  return clockOf(result.Item ?? {});
}

export async function setClock(sub: string, clock: Clock): Promise<void> {
  await docClient().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: userPk(sub), SK: PROFILE },
      UpdateExpression: 'SET clock = :clock',
      ExpressionAttributeValues: { ':clock': clock },
    }),
  );
}

export async function getQuietHours(sub: string): Promise<QuietHours> {
  const result = await docClient().send(
    new GetCommand({ TableName: tableName(), Key: { PK: userPk(sub), SK: PROFILE } }),
  );
  return quietHoursOf(result.Item ?? {});
}

export async function setQuietHours(sub: string, quietHours: QuietHours): Promise<void> {
  await docClient().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: userPk(sub), SK: PROFILE },
      UpdateExpression: 'SET quietHours = :quietHours',
      ExpressionAttributeValues: { ':quietHours': quietHours },
    }),
  );
}

export async function setLastHousehold(sub: string, householdId: string): Promise<void> {
  await docClient().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: userPk(sub), SK: PROFILE },
      UpdateExpression: 'SET lastHouseholdId = :id',
      ExpressionAttributeValues: { ':id': householdId },
    }),
  );
}

export async function setTheme(sub: string, theme: Theme | null): Promise<void> {
  await docClient().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: userPk(sub), SK: PROFILE },
      UpdateExpression: 'SET theme = :theme',
      ExpressionAttributeValues: { ':theme': theme },
    }),
  );
}
