/**
 * LOCAL ONLY. Checks that CLAUDE_CODE_OAUTH_TOKEN (in .env) authenticates the Claude Agent SDK.
 * Sends one prompt, prints the reply, exits non-zero on failure. Sends no project data.
 * Run: npm run smoke:claude-token
 */
import { existsSync } from 'node:fs';
import { query } from '@anthropic-ai/claude-agent-sdk';

// Read the token from the environment; never hardcode it. A value already exported in the shell wins.
if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
  console.error('FAIL: set CLAUDE_CODE_OAUTH_TOKEN in .env first');
  process.exit(1);
}

let reply = '';
for await (const msg of query({
  prompt: 'Reply with exactly: token works',
  options: {
    maxTurns: 1,
    tools: [], // no built-in tools: a plain text round trip
    settingSources: [], // ignore local Claude settings and CLAUDE.md
    persistSession: false,
  },
})) {
  if (msg.type === 'assistant') {
    if (msg.error) console.error(`assistant error: ${msg.error}`);
    for (const block of msg.message.content) if (block.type === 'text') { console.log(block.text); reply += block.text; }
  } else if (msg.type === 'result' && msg.subtype !== 'success') {
    console.error(`result: ${msg.subtype}`);
  }
}

const ok = /token works/i.test(reply);
console.log(`${ok ? 'PASS' : 'FAIL'}: Claude OAuth token`);
if (!ok) process.exitCode = 1;
