/**
 * AWS resources for The Weekly Split signup (CDK app, us-east-1).
 *
 * - DynamoDB table of subscribers, keyed by email, with an index on the confirm/unsubscribe token.
 *   Unconfirmed addresses expire through TTL on `expiresAt`.
 * - SES domain identity for hybridracingco.com: DKIM, a custom MAIL FROM domain (mail.) and a
 *   DMARC record, all written to the Route 53 zone.
 * - Lambda function behind a public function URL that handles subscribe, confirm and unsubscribe.
 *
 * Deploy: cd infra/newsletter && npm ci && npx cdk deploy
 * The SignupUrl output is the endpoint the site form posts to (src/lib/site.ts).
 */
import { App, CfnOutput, Duration, RemovalPolicy, Stack } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as ses from 'aws-cdk-lib/aws-ses';
import { fileURLToPath } from 'node:url';

const DOMAIN = 'hybridracingco.com';
const HOSTED_ZONE_ID = 'Z1029573DC3QNS94QPB8';
/** The site's first domain. It redirects to DOMAIN; its origins stay allowed for pages cached there. */
const OLD_DOMAIN = 'hybridraceco.com';
const SITE_URL = `https://${DOMAIN}/`;
const FROM_ADDRESS = `Hybrid Racing Co <hello@${DOMAIN}>`;
const ALLOWED_ORIGINS = [
  `https://${DOMAIN}`,
  `https://www.${DOMAIN}`,
  `https://${OLD_DOMAIN}`,
  `https://www.${OLD_DOMAIN}`,
  'http://localhost:4321',
];
const TOKEN_INDEX = 'token-index';

const app = new App();
const stack = new Stack(app, 'HybridRaceCoNewsletter', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' },
  description: 'The Weekly Split newsletter signup for hybridracingco.com',
});

const zone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
  hostedZoneId: HOSTED_ZONE_ID,
  zoneName: DOMAIN,
});

new ses.EmailIdentity(stack, 'SendingDomain', {
  identity: ses.Identity.publicHostedZone(zone),
  mailFromDomain: `mail.${DOMAIN}`,
});

// Monitoring-only DMARC policy. DKIM and the MAIL FROM domain make SES mail pass alignment.
new route53.TxtRecord(stack, 'Dmarc', {
  zone,
  recordName: `_dmarc.${DOMAIN}`,
  values: ['v=DMARC1; p=none'],
});

const table = new dynamodb.TableV2(stack, 'Subscribers', {
  partitionKey: { name: 'email', type: dynamodb.AttributeType.STRING },
  billing: dynamodb.Billing.onDemand(),
  timeToLiveAttribute: 'expiresAt',
  pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
  removalPolicy: RemovalPolicy.RETAIN,
  globalSecondaryIndexes: [
    { indexName: TOKEN_INDEX, partitionKey: { name: 'token', type: dynamodb.AttributeType.STRING } },
  ],
});

const signup = new lambda.Function(stack, 'Signup', {
  runtime: lambda.Runtime.NODEJS_22_X,
  handler: 'index.handler',
  code: lambda.Code.fromAsset(fileURLToPath(new URL('../lambda', import.meta.url))),
  memorySize: 256,
  timeout: Duration.seconds(10),
  // Caps cost and sending rate if the public endpoint is abused.
  reservedConcurrentExecutions: 5,
  environment: {
    TABLE_NAME: table.tableName,
    TOKEN_INDEX,
    FROM_ADDRESS,
    SITE_URL,
  },
  logGroup: new logs.LogGroup(stack, 'SignupLogs', {
    retention: logs.RetentionDays.ONE_MONTH,
    removalPolicy: RemovalPolicy.DESTROY,
  }),
});

table.grantReadWriteData(signup);
signup.addToRolePolicy(
  new iam.PolicyStatement({
    actions: ['ses:SendEmail'],
    resources: [stack.formatArn({ service: 'ses', resource: 'identity', resourceName: DOMAIN })],
  }),
);

const url = signup.addFunctionUrl({
  authType: lambda.FunctionUrlAuthType.NONE,
  cors: {
    allowedOrigins: ALLOWED_ORIGINS,
    allowedMethods: [lambda.HttpMethod.POST],
    allowedHeaders: ['content-type', 'accept'],
    maxAge: Duration.hours(1),
  },
});

new CfnOutput(stack, 'SignupUrl', { value: url.url });
new CfnOutput(stack, 'TableName', { value: table.tableName });
