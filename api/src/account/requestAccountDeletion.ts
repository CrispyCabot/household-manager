import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import type { AccountDeletionResult } from './AccountDeletionResult.js';

const PROJECT = 'household-manager';

let lambdaClient: LambdaClient | undefined;

function deletionFunctionName(): string {
  const name = process.env.ACCOUNT_DELETION_FUNCTION;
  if (name === undefined || name === '') throw new Error('ACCOUNT_DELETION_FUNCTION is not set');
  return name;
}

/** Purges this account from every app on the shared pool, then deletes the Cognito user (chrisbridewell-infrastructure). */
export async function requestAccountDeletion(sub: string): Promise<AccountDeletionResult> {
  lambdaClient ??= new LambdaClient({});
  const result = await lambdaClient.send(
    new InvokeCommand({
      FunctionName: deletionFunctionName(),
      InvocationType: 'RequestResponse',
      Payload: JSON.stringify({ sub, requestedBy: PROJECT }),
    }),
  );
  const payload = result.Payload === undefined ? '' : Buffer.from(result.Payload).toString('utf-8');
  if (result.FunctionError !== undefined) throw new Error(`account-deletion failed: ${result.FunctionError} ${payload}`);
  return JSON.parse(payload) as AccountDeletionResult;
}
