import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';

export interface AccountPurgeConstructProps {
  readonly table: dynamodb.TableV2;
}
