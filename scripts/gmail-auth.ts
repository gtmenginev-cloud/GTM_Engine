/**
 * One-time: get a Gmail refresh token for the test sender mailbox (scopes gmail.send + gmail.readonly).
 * Needs GOOGLE_OAUTH_CLIENT_ID/SECRET of a Google Cloud OAuth client with redirect URI http://localhost:53682/callback.
 * Usage: npm run gmail:auth  → open the printed URL signed in as the test sender → paste GMAIL_REFRESH_TOKEN into .env.local
 */
import { createServer } from 'node:http';

process.loadEnvFile?.('.env.local');
const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
if (!id || !secret) { console.error('Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env.local'); process.exit(1); }
const redirect = 'http://localhost:53682/callback';
const state = crypto.randomUUID();
const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
url.search = new URLSearchParams({
  client_id: id, redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent', state,
  scope: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly',
}).toString();
console.log(`Open this URL as the test sender mailbox:\n\n${url}\n`);
const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? '/', redirect);
  if (u.pathname !== '/callback') return void res.end();
  if (u.searchParams.get('state') !== state) { res.end('State mismatch'); return; }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: u.searchParams.get('code') ?? '', client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
  });
  const j = (await r.json()) as { refresh_token?: string; error_description?: string };
  res.end(j.refresh_token ? 'Done. Return to the terminal.' : `Failed: ${j.error_description}`);
  console.log(j.refresh_token ? `GMAIL_REFRESH_TOKEN=${j.refresh_token}` : `Failed: ${j.error_description ?? 'no refresh token returned'}`);
  server.close();
});
server.listen(53682);
