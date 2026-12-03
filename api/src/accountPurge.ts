import type { AccountPurgeRequest } from './account/AccountPurgeRequest.js';
import type { AccountPurgeSummary } from './account/AccountPurgeSummary.js';
import { purgeAccount } from './account/purgeAccount.js';

const SUB_PATTERN = /^[0-9a-f-]{36}$/i;

/** Invoked by the shared `account-deletion` Lambda (chrisbridewell-infrastructure); a throw reports the purge as failed. */
export async function handler(event: AccountPurgeRequest): Promise<AccountPurgeSummary> {
  if (typeof event.sub !== 'string' || !SUB_PATTERN.test(event.sub)) throw new Error('sub must be a Cognito user sub');
  const email = typeof event.email === 'string' && event.email !== '' ? event.email : null;
  const summary = await purgeAccount(event.sub, email);
  console.log(JSON.stringify({ msg: 'account purged', sub: event.sub, ...summary }));
  return summary;
}
