import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as acm from 'aws-cdk-lib/aws-certificatemanager';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { fileURLToPath } from 'node:url';
import type { RouteThrottle } from './route-throttle.js';

export const API_RATE_LIMIT = 20;
export const API_BURST_LIMIT = 40;
export const API_RESERVED_CONCURRENCY = 5;

// Unauthenticated device routes, the notify route that sends email and pushes, and account deletion.
export const ROUTE_THROTTLES: readonly RouteThrottle[] = [
  { method: apigwv2.HttpMethod.POST, path: '/v1/devices/pair', rateLimit: 1, burstLimit: 5 },
  { method: apigwv2.HttpMethod.GET, path: '/v1/devices/pair/{code}', rateLimit: 5, burstLimit: 10 },
  { method: apigwv2.HttpMethod.POST, path: '/v1/devices/token', rateLimit: 2, burstLimit: 5 },
  { method: apigwv2.HttpMethod.POST, path: '/v1/households/{hid}/notify', rateLimit: 1, burstLimit: 2 },
  { method: apigwv2.HttpMethod.DELETE, path: '/v1/account', rateLimit: 1, burstLimit: 2 },
];

export interface ApiConstructProps {
  readonly table: dynamodb.TableV2;
  readonly userPoolId: string;
  readonly userPoolClientId: string;
  readonly domainName?: string;
  readonly certificate?: acm.ICertificate;
}

export class ApiConstruct extends Construct {
  readonly httpApi: apigwv2.HttpApi;
  readonly fn: NodejsFunction;
  readonly domain: apigwv2.DomainName | undefined;

  constructor(scope: Construct, id: string, props: ApiConstructProps) {
    super(scope, id);

    const logGroup = new logs.LogGroup(this, 'FnLogGroup', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.fn = new NodejsFunction(this, 'Fn', {
      entry: fileURLToPath(new URL('../../../api/src/lambda.ts', import.meta.url)),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      // Account deletion waits on the shared account-deletion Lambda (25 s), under API Gateway's 30 s.
      timeout: Duration.seconds(29),
      reservedConcurrentExecutions: API_RESERVED_CONCURRENCY,
      logGroup,
      environment: {
        TABLE_NAME: props.table.tableName,
        USER_POOL_ID: props.userPoolId,
        USER_POOL_CLIENT_ID: props.userPoolClientId,
        NODE_OPTIONS: '--enable-source-maps',
      },
      bundling: { minify: true, sourceMap: true },
    });

    props.table.grantReadWriteData(this.fn);

    if (props.domainName !== undefined && props.certificate !== undefined) {
      this.domain = new apigwv2.DomainName(this, 'DomainName', {
        domainName: props.domainName,
        certificate: props.certificate,
      });
    }

    const integration = new HttpLambdaIntegration('DefaultIntegration', this.fn);
    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      ...(this.domain === undefined ? {} : { defaultDomainMapping: { domainName: this.domain } }),
      // Hono owns CORS. Deliberately NOT named 'Default' — see the
      // Poster Walls Editor api.ts comment on logical-ID collisions if this
      // needs revisiting.
      defaultIntegration: integration,
    });

    const stage = this.httpApi.defaultStage?.node.defaultChild as apigwv2.CfnStage;
    stage.defaultRouteSettings = { throttlingRateLimit: API_RATE_LIMIT, throttlingBurstLimit: API_BURST_LIMIT };
    const routeSettings: Record<string, { ThrottlingRateLimit: number; ThrottlingBurstLimit: number }> = {};
    for (const throttle of ROUTE_THROTTLES) {
      const [route] = this.httpApi.addRoutes({ path: throttle.path, methods: [throttle.method], integration });
      stage.node.addDependency(route!);
      routeSettings[`${throttle.method} ${throttle.path}`] = {
        ThrottlingRateLimit: throttle.rateLimit,
        ThrottlingBurstLimit: throttle.burstLimit,
      };
    }
    stage.routeSettings = routeSettings;
  }
}
