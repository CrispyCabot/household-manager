import { ArnFormat, Duration, RemovalPolicy, Stack } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { fileURLToPath } from 'node:url';
import type { AccountPurgeConstructProps } from './AccountPurgeConstructProps.js';

export const ACCOUNT_PURGE_FUNCTION_NAME = 'household-manager-account-purge';
export const ACCOUNT_PURGE_RESERVED_CONCURRENCY = 2;
// The shared account-deletion Lambda (chrisbridewell-infrastructure) invokes every function listed here.
export const ACCOUNT_PURGE_REGISTRATION = '/core/account-deletion/purgers/household-manager';

export class AccountPurgeConstruct extends Construct {
  readonly fn: NodejsFunction;

  constructor(scope: Construct, id: string, props: AccountPurgeConstructProps) {
    super(scope, id);

    const logGroup = new logs.LogGroup(this, 'FnLogGroup', {
      logGroupName: `/aws/lambda/${ACCOUNT_PURGE_FUNCTION_NAME}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.fn = new NodejsFunction(this, 'Fn', {
      functionName: ACCOUNT_PURGE_FUNCTION_NAME,
      entry: fileURLToPath(new URL('../../../api/src/accountPurge.ts', import.meta.url)),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(20),
      reservedConcurrentExecutions: ACCOUNT_PURGE_RESERVED_CONCURRENCY,
      logGroup,
      environment: {
        TABLE_NAME: props.table.tableName,
        NODE_OPTIONS: '--enable-source-maps',
      },
      bundling: { minify: true, sourceMap: true },
    });

    props.table.grantReadWriteData(this.fn);
    this.fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['secretsmanager:DeleteSecret'],
        resources: [
          Stack.of(this).formatArn({
            service: 'secretsmanager',
            resource: 'secret',
            resourceName: 'household-manager/google/*',
            arnFormat: ArnFormat.COLON_RESOURCE_NAME,
          }),
        ],
      }),
    );

    new ssm.StringParameter(this, 'Registration', {
      parameterName: ACCOUNT_PURGE_REGISTRATION,
      description: 'household-manager purge Lambda, run by the shared account-deletion Lambda',
      stringValue: this.fn.functionName,
    });
  }
}
