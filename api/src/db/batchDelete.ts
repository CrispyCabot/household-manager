import { BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { ItemKey } from './ItemKey.js';
import { docClient, tableName } from './client.js';

const BATCH_SIZE = 25;
const MAX_ATTEMPTS = 5;

export async function batchDelete(items: ItemKey[]): Promise<void> {
  const keys = [...new Map(items.map((k) => [`${k.PK}\u0000${k.SK}`, k])).values()];
  for (let start = 0; start < keys.length; start += BATCH_SIZE) {
    let pending = keys.slice(start, start + BATCH_SIZE).map((Key) => ({ DeleteRequest: { Key } }));
    for (let attempt = 1; pending.length > 0; attempt++) {
      if (attempt > MAX_ATTEMPTS) throw new Error(`${pending.length} deletes still unprocessed after ${MAX_ATTEMPTS} attempts`);
      if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
      const result = await docClient().send(new BatchWriteCommand({ RequestItems: { [tableName()]: pending } }));
      pending = (result.UnprocessedItems?.[tableName()] ?? []) as typeof pending;
    }
  }
}
