import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';

export interface RouteThrottle {
  readonly method: apigwv2.HttpMethod;
  readonly path: string;
  readonly rateLimit: number;
  readonly burstLimit: number;
}
