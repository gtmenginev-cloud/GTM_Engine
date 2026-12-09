/**
 * Research worker end to end (PHASE_CLAUDE_RESEARCH.md section 7) against a fake n8n HTTP server and a mocked Agent SDK
 * `query`. Synthetic .example data only. No network beyond 127.0.0.1, no real model.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { n8nClient } from '../../lib/integrations/n8n/client';
import type { ResearchResultRequest } from '../../lib/integrations/n8n/contract';
import { BLOCKED_TOOLS, claudeChildEnv, claudeProvider, geminiProvider, parseJsonText } from '../../scripts/n8n/research/providers';
import { runBatch } from '../../scripts/n8n/research/run';
import { parseWorkerArgs, startProblems } from '../../scripts/n8n/research/start';

const ROOT = join(import.meta.dirname, '..', '..');
const fixture = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'research-queue.example.json'), 'utf8'));
const SECRET = 'webhook-secret-for-tests';
const TOKEN = 'sk-ant-oat-fake-token-for-tests';
const VENDOR = /probe offshore|probeoffshore/i;

// A queue with every case: a full account, one whose research fails twice, one with no usable contacts, a broken row.
const queue = {
  config: fixture.config,
  accounts: [
    fixture.accounts[0],
    fixture.accounts[1],
    { ...fixture.accounts[0], domain: 'fixture-empty.example', company: 'Fixture Empty Ltd' },
    { domain: 'fixture-broken.example', abVariant: 'B' },
  ],
};

// Fake n8n ------------------------------------------------------------------------------------------------------------
type Req = { method: string; path: string; secret: string | undefined; body: unknown };
async function fakeN8n() {
  const reqs: Req[] = [];
  const read = (r: IncomingMessage) => new Promise<string>((res) => { let s = ''; r.on('data', (c) => (s += c)); r.on('end', () => res(s)); });
  const server = createServer(async (req, res) => {
    const raw = await read(req);
    const body = raw ? JSON.parse(raw) : undefined;
    const url = new URL(req.url ?? '/', 'http://x');
    reqs.push({ method: req.method ?? '', path: `${url.pathname}${url.search}`, secret: req.headers['x-gtm-secret'] as string | undefined, body });
    const send = (code: number, b: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (url.pathname === '/webhook/gtm/research-queue') return send(200, queue);
    if (url.pathname === '/webhook/gtm/research-result') return send(200, { ok: true, domain: body.domain, status: body.status, contacts: [] });
    if (url.pathname === '/webhook/gtm/run') return send(200, { started: true, stage: body.stage });
    send(404, { error: 'not found' });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/webhook`;
  return { reqs, base, close: () => new Promise<void>((r) => server.close(() => r())) };
}

// Mocked Agent SDK -----------------------------------------------------------------------------------------------------
type Seen = { prompt: string; options: Options };
const between = (s: string, label: string) => s.split('\n').find((l) => l.startsWith(label))!.slice(label.length).trim();
function fakeQuery(seen: Seen[]) {
  return ({ prompt, options }: { prompt: string; options?: Options }) => {
    seen.push({ prompt, options: options! });
    const system = String(options!.systemPrompt);
    let out: unknown;
    if (system.startsWith('You research')) {
      if (prompt.includes('Fixture Clinics Group')) throw new Error('model overloaded');
      const empty = prompt.includes('Fixture Empty Ltd');
      out = {
        platformName: 'the dealer portal', platformDescription: 'Dealers order parts.', platformUsers: 'dealers', inHouseEngineering: 'a small IT team',
        companyNews: 'Opened a depot (synthetic).', sources: ['https://fixture-freight.example/about', 'not a url', 'https://www.probeoffshore.example/case'],
        contacts: empty
          ? [{ apolloId: 'not-a-leader', roleType: 'CEO', roleAngle: 'a', hook: 'h', hookSource: '', hookIsPersonal: false }]
          : ['not-a-leader', 'fixture-apollo-104', 'fixture-apollo-101', 'fixture-apollo-102', 'fixture-apollo-103'].map((id, i) => ({
            apolloId: id, roleType: ['CEO', 'CEO', 'CFO', 'COO', 'CTO'][i], roleAngle: 'Owns the budget for Probe Offshore Services.', hook: 'Opened a new depot.', hookSource: 'https://fixture-freight.example/news', hookIsPersonal: false,
          })),
      };
    } else {
      const critic = system.startsWith('You review');
      const proof = between(prompt, 'Proof line (put it in email 1 exactly as written):');
      const question = between(prompt, 'Variant question (put it in email 1 exactly as written):');
      const first = between(prompt, 'First name:');
      out = {
        // the writer's email 1 is too long; the critic fixes it
        email1: { subject: 'The dealer portal', body: `Hi ${first}, ${question} ${proof} Worth a 20-minute call?${critic ? '' : ' padding'.repeat(100)}` },
        email2: { subject: 'Re: portal', body: `Hi ${first}, one idea on keeping the portal moving. avery.s@fixture-freight.example` },
        email3: { subject: 'Last note', body: 'A $1,000 delivery audit gives an honest keep, renegotiate or switch answer.' },
        linkedin1: `Hi ${first}, happy to connect.`, linkedin2: 'Open to a short call?', draftBasis: 'Cost angle.',
      };
    }
    return (async function* () {
      yield { type: 'result', subtype: 'success', is_error: false, result: '', structured_output: out, modelUsage: { 'claude-fake-helper': { outputTokens: 5 }, 'claude-fake-model': { outputTokens: 900 } } };
    })() as never;
  };
}

const env = { N8N_WEBHOOK_BASE_URL: '', N8N_WEBHOOK_SECRET: SECRET, CLAUDE_CODE_OAUTH_TOKEN: TOKEN, PATH: '/usr/bin', HOME: '/home/x', SUPABASE_SECRET_KEY: 'supabase-secret', GEMINI_API_KEY: 'gemini-key' };

test('live batch: queue read once, one result per account, retry then Research Failed, sync once, counts-only output', async () => {
  const n8n = await fakeN8n();
  const seen: Seen[] = [];
  const logs: string[] = [];
  try {
    const counts = await runBatch({
      model: claudeProvider({ query: fakeQuery(seen), env }), limit: 5, dryRun: false,
      n8n: n8nClient({ env: { ...env, N8N_WEBHOOK_BASE_URL: n8n.base }, timeoutMs: 5000 }), log: (l) => logs.push(l),
    });
    const paths = n8n.reqs.map((r) => `${r.method} ${r.path}`);
    assert.deepEqual(paths, ['GET /webhook/gtm/research-queue?limit=5', ...Array(4).fill('POST /webhook/gtm/research-result'), 'POST /webhook/gtm/run']);
    for (const r of n8n.reqs) assert.equal(r.secret, SECRET);
    assert.deepEqual(n8n.reqs.at(-1)!.body, { stage: 'sync' });

    const posted = n8n.reqs.filter((r) => r.path.endsWith('research-result')).map((r) => r.body as ResearchResultRequest);
    assert.deepEqual(posted.map((p) => [p.domain, p.status]), [
      ['fixture-freight.example', 'Briefed'], ['fixture-clinics.example', 'Research Failed'], ['fixture-empty.example', 'No Contacts'], ['fixture-broken.example', 'Research Failed'],
    ]);
    const briefed = posted[0];
    assert.deepEqual(briefed.contacts.map((c) => c.apolloId), ['fixture-apollo-104', 'fixture-apollo-101', 'fixture-apollo-102'], 'leaders only, max 3, in order');
    assert.deepEqual(briefed.contacts.map((c) => c.sequence.proofLine), [fixture.config.proofLines.cost, fixture.config.proofLines.cost, fixture.config.proofLines.handover]);
    assert.ok(briefed.contacts[0].sequence.email1.body.includes('Is the dealer portal costing more each year'));
    assert.ok(briefed.contacts.every((c) => c.sequence.lintIssues.length === 0), 'the critic fixed the writer\'s length issue');
    assert.equal(briefed.model, 'claude-fake-model');
    assert.match(briefed.brief, /^## Fixture Freight Co: research brief/);
    assert.deepEqual(briefed.briefSources, ['https://fixture-freight.example/about', 'https://fixture-freight.example/news'], 'URLs only, deduplicated, the vendor\'s own page scrubbed out');
    assert.doesNotMatch(briefed.brief, VENDOR, 'the brief never names the vendor');
    assert.doesNotMatch(JSON.stringify(briefed.contacts), VENDOR);
    assert.equal(posted[2].contacts.length, 0);
    assert.ok(posted[2].brief.includes('none matched the leaders list'));

    // model calls: freight 1 research + 3 contacts x (writer + critic) = 7; clinics 2 (retry); empty 1
    assert.equal(counts.modelCalls, 10);
    assert.equal(counts.modelRetries, 1);
    assert.deepEqual([counts.briefed, counts.noContacts, counts.failed, counts.invalidRows, counts.posted, counts.syncStarted], [1, 1, 2, 1, 4, true]);

    // SDK options: research may only search and fetch; drafting has no tools; no settings, no MCP, no saved session
    const research = seen.filter((s) => String(s.options.systemPrompt).startsWith('You research'));
    const drafting = seen.filter((s) => !String(s.options.systemPrompt).startsWith('You research'));
    assert.equal(research.length, 4);
    assert.equal(drafting.length, 6);
    for (const s of research) {
      assert.deepEqual(s.options.tools, ['WebSearch', 'WebFetch']);
      assert.deepEqual(s.options.allowedTools, ['WebSearch', 'WebFetch']);
    }
    for (const s of drafting) assert.deepEqual(s.options.tools, []);
    for (const s of seen) {
      for (const t of ['Bash', 'Read', 'Write', 'Edit']) assert.ok(s.options.disallowedTools!.includes(t), t);
      assert.deepEqual(s.options.settingSources, []);
      assert.deepEqual(s.options.mcpServers, {});
      assert.equal(s.options.strictMcpConfig, true);
      assert.equal(s.options.permissionMode, 'dontAsk');
      assert.equal(s.options.persistSession, false);
      assert.ok(s.options.maxTurns! <= 24);
      assert.ok(s.options.outputFormat?.type === 'json_schema');
      assert.equal('$schema' in s.options.outputFormat.schema, false, 'Claude Code rejects the 2020-12 meta-schema URI');
      assert.equal(s.options.env!.CLAUDE_CODE_OAUTH_TOKEN, TOKEN);
      assert.deepEqual(Object.keys(s.options.env!).sort(), ['CLAUDE_AGENT_SDK_CLIENT_APP', 'CLAUDE_CODE_OAUTH_TOKEN', 'HOME', 'PATH'], 'no other secret reaches the child process');
      assert.ok(!s.options.cwd!.startsWith(ROOT), 'the session runs in an empty folder, not the repo');
      // vendor terms never reach a prompt
      assert.doesNotMatch(s.prompt, VENDOR);
      assert.doesNotMatch(String(s.options.systemPrompt), VENDOR);
    }

    // output: counts and fixed text only
    const out = logs.join('\n');
    for (const leak of ['Fixture', 'fixture-', 'Avery', 'Casey', 'Jordan', '@', 'dealer portal', 'Hi ', TOKEN, SECRET, 'model overloaded', 'Probe']) assert.ok(!out.includes(leak), `log leaks ${leak}`);
    assert.match(out, /accounts 4: briefed 1, no contacts 1, research failed 2, invalid rows 1/);
  } finally {
    await n8n.close();
  }
});

test('no Briefed account: results are posted but the sync is not started', async () => {
  const n8n = await fakeN8n();
  try {
    const failing = () => { throw new Error('down'); };
    const counts = await runBatch({ model: claudeProvider({ query: failing, env }), limit: 1, dryRun: false, n8n: n8nClient({ env: { ...env, N8N_WEBHOOK_BASE_URL: n8n.base } }), log: () => {} });
    assert.deepEqual(n8n.reqs.map((r) => r.path), ['/webhook/gtm/research-queue?limit=1', '/webhook/gtm/research-result']);
    assert.equal((n8n.reqs[1].body as ResearchResultRequest).status, 'Research Failed');
    assert.equal(counts.syncStarted, false);
  } finally {
    await n8n.close();
  }
});

test('dry run: never calls n8n, reads the fixture, hands each would-post body to printBody', async () => {
  const n8n = await fakeN8n();
  const bodies: ResearchResultRequest[] = [];
  try {
    const counts = await runBatch({
      model: claudeProvider({ query: fakeQuery([]), env }), limit: 2, dryRun: true, fixture, log: () => {}, printBody: (b) => bodies.push(b),
      n8n: n8nClient({ env: { ...env, N8N_WEBHOOK_BASE_URL: n8n.base } }),
    });
    assert.equal(n8n.reqs.length, 0);
    assert.deepEqual(bodies.map((b) => b.status), ['Briefed', 'Research Failed']);
    assert.equal(counts.posted, 0);
    assert.equal(counts.syncStarted, false);
  } finally {
    await n8n.close();
  }
});

test('start checks: refuses Vercel, production, a missing token, and Gemini without GEMINI_PAID=true', () => {
  const ok = { CLAUDE_CODE_OAUTH_TOKEN: TOKEN, N8N_WEBHOOK_BASE_URL: 'https://n8n.example/webhook', N8N_WEBHOOK_SECRET: SECRET };
  const live = { limit: 3, dryRun: false, provider: 'claude' as const };
  assert.deepEqual(startProblems(ok, live), []);
  assert.match(startProblems({ ...ok, VERCEL: '1' }, live).join(), /VERCEL is set/);
  assert.match(startProblems({ ...ok, NODE_ENV: 'production' }, live).join(), /NODE_ENV=production/);
  assert.match(startProblems({ ...ok, CLAUDE_CODE_OAUTH_TOKEN: ' ' }, live).join(), /CLAUDE_CODE_OAUTH_TOKEN is not set/);
  assert.match(startProblems({ ...ok, GEMINI_API_KEY: 'k' }, { ...live, provider: 'gemini' }).join(), /GEMINI_PAID=true/);
  assert.deepEqual(startProblems({ ...ok, GEMINI_API_KEY: 'k', GEMINI_PAID: 'true' }, { ...live, provider: 'gemini' }), []);
  assert.match(startProblems({ CLAUDE_CODE_OAUTH_TOKEN: TOKEN }, live).join(), /N8N_WEBHOOK_BASE_URL/);
  assert.deepEqual(startProblems({ CLAUDE_CODE_OAUTH_TOKEN: TOKEN }, { ...live, dryRun: true }), [], 'a dry run needs no n8n settings');
  for (const p of startProblems({ VERCEL: '1', NODE_ENV: 'production', GEMINI_API_KEY: 'gemini-key' }, { ...live, provider: 'gemini' })) assert.ok(!p.includes('gemini-key'));
  assert.deepEqual(parseWorkerArgs(['--limit', '2', '--dry-run']), { limit: 2, dryRun: true, provider: 'claude' });
  assert.deepEqual(parseWorkerArgs([]), { limit: 3, dryRun: false, provider: 'claude' });
  for (const bad of [['--limit', '6'], ['--limit', '0'], ['--provider', 'openai'], ['--bogus']]) assert.ok('error' in parseWorkerArgs(bad), bad.join(' '));
});

test('CLI: exits before any call on Vercel and for Gemini without GEMINI_PAID=true', () => {
  const run = (extra: Record<string, string>, args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/n8n/research-worker.ts', ...args], {
    cwd: ROOT, encoding: 'utf8', timeout: 60_000, env: { NODE_ENV: 'development', PATH: process.env.PATH, HOME: process.env.HOME, N8N_WEBHOOK_BASE_URL: 'http://127.0.0.1:9/never', N8N_WEBHOOK_SECRET: SECRET, ...extra },
  });
  const vercel = run({ VERCEL: '1', CLAUDE_CODE_OAUTH_TOKEN: TOKEN }, ['--limit', '1']);
  assert.equal(vercel.status, 1);
  assert.match(vercel.stderr, /Not started: VERCEL is set/);
  const gemini = run({ GEMINI_PAID: 'false', GEMINI_API_KEY: 'gemini-key' }, ['--provider', 'gemini', '--dry-run']);
  assert.equal(gemini.status, 1);
  assert.match(gemini.stderr, /needs GEMINI_PAID=true/);
  assert.ok(!`${vercel.stdout}${vercel.stderr}${gemini.stdout}${gemini.stderr}`.includes(TOKEN));
});

test('providers: child env carries only the token; JSON text parsing; Gemini sources from grounding', async () => {
  assert.deepEqual(Object.keys(claudeChildEnv(env)).sort(), ['CLAUDE_AGENT_SDK_CLIENT_APP', 'CLAUDE_CODE_OAUTH_TOKEN', 'HOME', 'PATH']);
  assert.ok(BLOCKED_TOOLS.includes('Bash'));
  assert.deepEqual(parseJsonText('Here:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => parseJsonText('no json'), /no JSON object/);

  const calls: { config?: Record<string, unknown> }[] = [];
  const models = {
    generateContent: async (req: { config?: Record<string, unknown> }) => {
      calls.push(req);
      const research = Array.isArray(req.config?.tools);
      return {
        text: research ? 'Result:\n```json\n{"platformName":"p","platformDescription":"","platformUsers":"","inHouseEngineering":"","companyNews":"","sources":[],"contacts":[]}\n```' : '{"email1":{"subject":"s","body":"b"},"email2":{"subject":"s","body":"b"},"email3":{"subject":"s","body":"b"},"linkedin1":"l","linkedin2":"l","draftBasis":""}',
        candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://fixture-freight.example/g' } }] } }],
      };
    },
  };
  const g = geminiProvider({ models: models as never, env: { GEMINI_MODEL_DRAFT: 'gemini-fake' } });
  const { researchOutput, draftOutput } = await import('../../scripts/n8n/research/schemas');
  const r = await g.call({ kind: 'research', system: 's', prompt: 'p', schema: researchOutput(['CEO']) });
  assert.deepEqual(r.sources, ['https://fixture-freight.example/g']);
  assert.equal(r.model, 'gemini-fake');
  await g.call({ kind: 'draft', system: 's', prompt: 'p', schema: draftOutput });
  assert.deepEqual(calls[0].config?.tools, [{ googleSearch: {} }]);
  assert.equal(calls[1].config?.tools, undefined, 'drafting uses no tools');
  assert.equal(calls[1].config?.responseMimeType, 'application/json');
});
