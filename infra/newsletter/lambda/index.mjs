/**
 * Signup endpoint for The Weekly Split, served from a Lambda function URL.
 *
 *   POST /subscribe    email (plus the "company" honeypot) as JSON or form data. Stores the
 *                      address as pending and sends the welcome email with a confirm link.
 *   GET  /confirm      ?token= from the welcome email. Marks the address confirmed.
 *   POST /unsubscribe  token in the query string or the body. Marks the address unsubscribed.
 *                      Also answers one-click unsubscribe from mail clients (RFC 8058).
 *
 * Requests that ask for JSON (Accept: application/json) get JSON back. Plain form posts and
 * link clicks are redirected to the matching page under /newsletter/ on the site.
 *
 * Email addresses are never written to the logs.
 */
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  UpdateItemCommand,
} from '@aws-sdk/client-dynamodb';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { randomBytes } from 'node:crypto';
import { welcomeEmail } from './email.mjs';

const DAY = 86400;
/** Don't resend the welcome email to a pending address more often than this (seconds). */
const RESEND_AFTER = 10 * 60;
/** Unconfirmed addresses are deleted by DynamoDB TTL after this long (seconds). */
const PENDING_TTL = 30 * DAY;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

export function createHandler({ ddb, ses, env, now = () => Math.floor(Date.now() / 1000) }) {
  const { TABLE_NAME, TOKEN_INDEX, FROM_ADDRESS, SITE_URL } = env;
  const page = (path) => new URL(path, SITE_URL).href;

  async function subscribe(event) {
    const form = parseBody(event);
    // Bots fill in every field. Give them the normal reply and store nothing.
    if (form.company) return done(event);

    const email = String(form.email ?? '').trim().toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email)) {
      return wantsJson(event)
        ? json(400, { ok: false, error: 'invalid_email' })
        : redirect(page('/newsletter/problem/'));
    }

    const t = now();
    const { Item: existing } = await ddb.send(
      new GetItemCommand({ TableName: TABLE_NAME, Key: { email: { S: email } } }),
    );
    const status = existing?.status?.S;
    if (status === 'confirmed') return done(event);
    if (status === 'pending' && t - Number(existing.lastSentAt?.N ?? 0) < RESEND_AFTER) {
      return done(event);
    }

    const token =
      status === 'pending' && existing.token?.S ? existing.token.S : randomBytes(24).toString('base64url');
    await ddb.send(
      new PutItemCommand({
        TableName: TABLE_NAME,
        Item: {
          email: { S: email },
          status: { S: 'pending' },
          token: { S: token },
          createdAt: { N: String(existing?.createdAt?.N ?? t) },
          lastSentAt: { N: String(t) },
          expiresAt: { N: String(t + PENDING_TTL) },
        },
      }),
    );

    const api = `https://${event.requestContext.domainName}`;
    const message = welcomeEmail({
      siteUrl: page('/'),
      confirmUrl: `${api}/confirm?token=${token}`,
      unsubscribeUrl: page(`/newsletter/unsubscribe/?token=${token}`),
    });
    await ses.send(
      new SendEmailCommand({
        FromEmailAddress: FROM_ADDRESS,
        Destination: { ToAddresses: [email] },
        Content: {
          Simple: {
            Subject: { Data: message.subject, Charset: 'UTF-8' },
            Body: {
              Text: { Data: message.text, Charset: 'UTF-8' },
              Html: { Data: message.html, Charset: 'UTF-8' },
            },
            Headers: [
              { Name: 'List-Unsubscribe', Value: `<${api}/unsubscribe?token=${token}>` },
              { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' },
            ],
          },
        },
      }),
    );
    return done(event);
  }

  async function confirm(event) {
    const item = await findByToken(event.queryStringParameters?.token);
    if (!item || item.status.S === 'unsubscribed') return redirect(page('/newsletter/problem/'));
    if (item.status.S === 'pending') {
      await ddb.send(
        new UpdateItemCommand({
          TableName: TABLE_NAME,
          Key: { email: item.email },
          UpdateExpression: 'SET #status = :confirmed, confirmedAt = :t REMOVE expiresAt',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':confirmed': { S: 'confirmed' }, ':t': { N: String(now()) } },
        }),
      );
    }
    return redirect(page('/newsletter/confirmed/'));
  }

  async function unsubscribe(event) {
    const form = parseBody(event);
    const oneClick = form['List-Unsubscribe'] === 'One-Click';
    const item = await findByToken(event.queryStringParameters?.token ?? form.token);
    if (!item) {
      if (oneClick) return text(404, 'Link not recognised');
      return wantsJson(event)
        ? json(404, { ok: false, error: 'invalid_token' })
        : redirect(page('/newsletter/problem/'));
    }
    if (item.status.S !== 'unsubscribed') {
      await ddb.send(
        new UpdateItemCommand({
          TableName: TABLE_NAME,
          Key: { email: item.email },
          UpdateExpression: 'SET #status = :unsubscribed, unsubscribedAt = :t REMOVE expiresAt',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':unsubscribed': { S: 'unsubscribed' }, ':t': { N: String(now()) } },
        }),
      );
    }
    if (oneClick) return text(200, 'Unsubscribed');
    return wantsJson(event) ? json(200, { ok: true }) : redirect(page('/newsletter/unsubscribed/'));
  }

  async function findByToken(token) {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return undefined;
    const { Items } = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: TOKEN_INDEX,
        KeyConditionExpression: '#token = :token',
        ExpressionAttributeNames: { '#token': 'token' },
        ExpressionAttributeValues: { ':token': { S: token } },
        Limit: 1,
      }),
    );
    return Items?.[0];
  }

  function done(event) {
    return wantsJson(event) ? json(200, { ok: true }) : redirect(page('/newsletter/check-your-email/'));
  }

  return async function handler(event) {
    const method = event.requestContext?.http?.method;
    const path = event.rawPath;
    try {
      if (method === 'POST' && path === '/subscribe') return await subscribe(event);
      if (method === 'GET' && path === '/confirm') return await confirm(event);
      if (method === 'POST' && path === '/unsubscribe') return await unsubscribe(event);
      return json(404, { ok: false, error: 'not_found' });
    } catch (err) {
      // Error names only: some service messages can include the address.
      console.error('newsletter error', method, path, err?.name);
      return wantsJson(event)
        ? json(500, { ok: false, error: 'server_error' })
        : redirect(page('/newsletter/problem/'));
    }
  };
}

function parseBody(event) {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  const type = event.headers?.['content-type'] ?? '';
  if (type.includes('application/json')) {
    try {
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function wantsJson(event) {
  return (event.headers?.accept ?? '').includes('application/json');
}

function json(statusCode, body) {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

function text(statusCode, body) {
  return { statusCode, headers: { 'content-type': 'text/plain; charset=utf-8' }, body };
}

function redirect(location) {
  return { statusCode: 303, headers: { location } };
}

export const handler = createHandler({
  ddb: new DynamoDBClient({}),
  ses: new SESv2Client({}),
  env: process.env,
});
