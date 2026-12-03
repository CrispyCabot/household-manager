import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { BOARD_SK_PREFIX, META, PROFILE, householdInviteSk, householdPk, invitePk, normalizeEmail, userPk } from '@hhm/shared';
import type { Member } from '@hhm/shared';
import { batchDelete } from '../db/batchDelete.js';
import { docClient, tableName } from '../db/client.js';
import { deleteConnection, loadConnection } from '../db/google.js';
import { deleteHousehold, listMembers, loadHousehold, removeMember } from '../db/households.js';
import { queryAllPages } from '../db/tasks.js';
import type { AccountPurgeSummary } from './AccountPurgeSummary.js';

const HOUSEHOLD_PREFIX = 'HH#';

/**
 * Removes everything this app holds for one account. Households only this person is in are
 * deleted; shared ones keep their content and lose only this person. Safe to run repeatedly:
 * the profile and switcher entries that lead back to the rest are deleted last.
 */
export async function purgeAccount(sub: string, email: string | null): Promise<AccountPurgeSummary> {
  const summary: AccountPurgeSummary = {
    householdsDeleted: 0,
    householdsLeft: 0,
    ownershipsTransferred: 0,
    assignmentsCleared: 0,
    googleConnectionsRemoved: 0,
    invitesRemoved: 0,
    userItemsDeleted: 0,
  };

  const userItems = await listUserItems(sub);
  const emails = new Set<string>();
  if (email !== null) emails.add(normalizeEmail(email));
  for (const item of userItems) {
    if (item.SK === PROFILE && typeof item.email === 'string') emails.add(normalizeEmail(item.email));
  }

  const householdIds = userItems
    .map((item) => String(item.SK))
    .filter((sk) => sk.startsWith(HOUSEHOLD_PREFIX))
    .map((sk) => sk.slice(HOUSEHOLD_PREFIX.length));

  for (const householdId of householdIds) {
    const members = await listMembers(householdId);
    for (const member of members) if (member.sub === sub) emails.add(normalizeEmail(member.email));
    const others = members.filter((m) => m.sub !== sub);

    if (others.length === 0) {
      await deleteHousehold(householdId);
      summary.householdsDeleted++;
      continue;
    }

    const connection = await loadConnection(householdId);
    if (connection?.connectedBy === sub && (await deleteConnection(householdId))) summary.googleConnectionsRemoved++;
    summary.assignmentsCleared += await clearAssignments(householdId, sub);
    if (await handOverOwnership(householdId, sub, others)) summary.ownershipsTransferred++;
    await removeMember(householdId, sub);
    summary.householdsLeft++;
  }

  for (const address of emails) summary.invitesRemoved += await removeInvitesTo(address);

  const remaining = await listUserItems(sub);
  await batchDelete(remaining.map((item) => ({ PK: userPk(sub), SK: String(item.SK) })));
  summary.userItemsDeleted = remaining.length;

  return summary;
}

function listUserItems(sub: string): Promise<Record<string, unknown>[]> {
  return queryAllPages({
    TableName: tableName(),
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': userPk(sub) },
  });
}

function isTaskSk(sk: string): boolean {
  const parts = sk.split('#');
  return parts.length === 4 && parts[2] === 'TASK';
}

async function clearAssignments(householdId: string, sub: string): Promise<number> {
  const assigned = await queryAllPages({
    TableName: tableName(),
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    FilterExpression: 'assigneeId = :sub',
    ExpressionAttributeValues: { ':pk': householdPk(householdId), ':sk': BOARD_SK_PREFIX, ':sub': sub },
  });

  let cleared = 0;
  for (const task of assigned) {
    const sk = String(task.SK);
    if (!isTaskSk(sk)) continue;
    const updated = await conditionalUpdate(
      new UpdateCommand({
        TableName: tableName(),
        Key: { PK: householdPk(householdId), SK: sk },
        UpdateExpression: 'SET assigneeId = :null, updatedAt = :now, version = version + :one',
        ConditionExpression: 'assigneeId = :sub',
        ExpressionAttributeValues: { ':null': null, ':now': new Date().toISOString(), ':one': 1, ':sub': sub },
      }),
    );
    if (updated) cleared++;
  }
  return cleared;
}

async function handOverOwnership(householdId: string, sub: string, others: Member[]): Promise<boolean> {
  const household = await loadHousehold(householdId);
  if (household === null || household.createdBy !== sub) return false;
  const [successor] = [...others].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  return conditionalUpdate(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: householdPk(householdId), SK: META },
      UpdateExpression: 'SET createdBy = :successor, updatedAt = :now, version = version + :one',
      ConditionExpression: 'createdBy = :sub',
      ExpressionAttributeValues: { ':successor': successor!.sub, ':now': new Date().toISOString(), ':one': 1, ':sub': sub },
    }),
  );
}

async function removeInvitesTo(email: string): Promise<number> {
  const invites = await queryAllPages({
    TableName: tableName(),
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': invitePk(email) },
  });
  await batchDelete(
    invites.flatMap((invite) => {
      const householdSk = String(invite.SK);
      return [
        { PK: invitePk(email), SK: householdSk },
        { PK: householdSk, SK: householdInviteSk(email) },
      ];
    }),
  );
  return invites.length;
}

async function conditionalUpdate(command: UpdateCommand): Promise<boolean> {
  try {
    await docClient().send(command);
    return true;
  } catch (err) {
    if (err instanceof Error && err.name === 'ConditionalCheckFailedException') return false;
    throw err;
  }
}
