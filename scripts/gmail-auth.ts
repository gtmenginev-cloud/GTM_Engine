/**
 * One-time: get a Gmail refresh token for the test sender mailbox (scopes gmail.send + gmail.readonly).
 * Needs GOOGLE_OAUTH_CLIENT_ID/SECRET of a Google Cloud OAuth client with redirect URI http://localhost:53682/callback.
 * Usage: npm run gmail:auth → open the printed URL signed in as the test sender → paste GMAIL_REFRESH_TOKEN into .env.local
 *
 * In a browser-based Codespace the final localhost page cannot load (localhost there is your own computer, not the
 * Codespace). That is fine: copy the full address from the browser's address bar and paste it into this terminal.
 */
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';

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

let done = false;
const rl = createInterface({ input: process.stdin, output: process.stdout });
const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? '/', redirect);
  if (u.pathname !== '/callback') return void res.end();
  res.end((await finish(u)) ? 'Done. Return to the terminal.' : 'Failed. See the terminal.');
});

/** Exchanges the code in a callback address for a refresh token. Returns true when the token was printed. */
async function finish(u: URL): Promise<boolean> {
  if (done) return true;
  const err = u.searchParams.get('error');
  if (err) { console.error(`Google returned an error: ${err}. Run npm run gmail:auth again.`); return stop(false); }
  if (u.searchParams.get('state') !== state) { console.error('That address is from a different sign-in (state mismatch). Use the link printed above.'); return false; }
  const code = u.searchParams.get('code');
  if (!code) { console.error('That address has no "code=" in it. Copy the whole address from the address bar.'); return false; }
  done = true;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id!, client_secret: secret!, redirect_uri: redirect, grant_type: 'authorization_code' }),
  });
  const j = (await r.json()) as { refresh_token?: string; error?: string; error_description?: string };
  console.log(j.refresh_token
    ? `\nGMAIL_REFRESH_TOKEN=${j.refresh_token}\n\nPut that line in .env.local, then run "clear" in this terminal.`
    : `Failed: ${j.error_description ?? j.error ?? 'no refresh token returned'}. Run npm run gmail:auth again (codes work once, for a few minutes).`);
  return stop(Boolean(j.refresh_token));
}

function stop(ok: boolean) {
  server.close();
  rl.close();
  return ok;
}

server.listen(53682);
console.log(`Open this URL as the test sender mailbox:\n\n${url}\n`);
console.log('After you allow access, if the localhost page does not load, copy the full address from the address bar');
console.log('(it starts with http://localhost:53682/callback?) and paste it here, then press Enter:\n');
rl.on('line', (line) => {
  const text = line.trim();
  if (!text) return;
  let u: URL;
  try { u = new URL(text); } catch { console.error('That is not an address. Paste the whole address from the address bar.'); return; }
  void finish(u);
});
