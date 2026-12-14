import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { OAuth2Client } from 'google-auth-library';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const clientId = process.env.GMAIL_CLIENT_ID?.trim();
const clientSecret = process.env.GMAIL_CLIENT_SECRET;
const redirectUri = 'http://localhost:3001/oauth2callback';

async function main() {
  if (!clientId || !clientSecret) {
    throw new Error('Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in server/.env before running this command');
  }

  const oauth = new OAuth2Client(clientId, clientSecret, redirectUri);
  const state = randomBytes(24).toString('hex');
  const authorizationUrl = oauth.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/gmail.send'],
    state,
  });
  const server = createServer();

  await new Promise<void>((resolve, reject) => {
    let finished = false;
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      if (server.listening) server.close();
      if (error) reject(error);
      else resolve();
    };
    const timeout = setTimeout(() => finish(new Error('Authorization timed out; run the command again')), 5 * 60 * 1000);

    server.on('request', (request, response) => {
      const url = new URL(request.url ?? '/', redirectUri);
      if (url.pathname !== '/oauth2callback') {
        response.writeHead(404).end('Not found');
        return;
      }
      if (url.searchParams.get('state') !== state) {
        response.writeHead(400).end('Authorization state did not match. Close this page and try again.');
        finish(new Error('OAuth state validation failed'));
        return;
      }
      const oauthError = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      if (oauthError || !code) {
        response.writeHead(400).end('Google authorization was not completed. You can close this page.');
        finish(new Error(`Google authorization failed: ${oauthError ?? 'missing authorization code'}`));
        return;
      }

      void oauth.getToken(code).then(({ tokens }) => {
        if (finished) return;
        if (!tokens.refresh_token) throw new Error('Google did not return a refresh token. Revoke this app grant and run the command again.');
        response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Authorization complete. You can close this page and return to the terminal.');
        console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
        console.log('Copy this value to the server environment as a secret. Do not commit it to source control.');
        finish();
      }).catch((error: unknown) => {
        if (finished) return;
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Authorization failed. Check the terminal for details.');
        finish(error instanceof Error ? error : new Error(String(error)));
      });
    });

    server.once('error', (error) => finish(error));
    server.listen(3001, 'localhost', () => {
      console.log('Open this URL in your browser and authorize the dedicated sender mailbox:');
      console.log(authorizationUrl);
    });
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
