/**
 * LOCAL ONLY. Calls the MCP endpoint with the official SDK client, the way Claude's connector does.
 * Does the acceptance flow: "research <company> with the OutSystems recipe" → answers written "by Claude".
 * Run: npx tsx --conditions=react-server scripts/smoke/mcp.ts
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createClient } from '@supabase/supabase-js';
import { hashToken, newToken } from '../../lib/mcp/auth';

process.loadEnvFile?.('.env.local');
const base = process.env.SMOKE_URL ?? 'http://localhost:3000';
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${msg}`); if (!ok) process.exitCode = 1; };
const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0]?.text ?? '');

async function connect(token: string) {
  const c = new Client({ name: 'smoke', version: '1.0.0' });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/api/mcp/${token}`)));
  return c;
}

// Tokens for a campaigns user and a leadership (read-only) user.
const mk = async (userId: string) => { const t = newToken(); await db.from('mcp_tokens').insert({ user_id: userId, token_hash: hashToken(t), name: 'smoke' }); return t; };
const campaignsTok = await mk('00000000-0000-4000-8000-000000000002');
const leadTok = await mk('00000000-0000-4000-8000-000000000006');

const bad = await fetch(`${base}/api/mcp/gtm_invalid`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
check(bad.status === 401, 'invalid token rejected with 401');

const c = await connect(campaignsTok);
const tools = (await c.listTools()).tools.map((t) => t.name);
check(['search_accounts', 'get_account', 'get_research_recipe', 'save_research_answers', 'list_proof_items', 'create_draft', 'log_note'].every((t) => tools.includes(t)), `all RESEARCH_ENGINE.md tools listed (${tools.join(', ')})`);
check(!tools.some((t) => /send/.test(t)), 'no tool can send');

const camps = JSON.parse(text(await c.callTool({ name: 'list_campaigns', arguments: {} }))) as { id: string; breadcrumb: string }[];
const wave3 = camps.find((x) => x.breadcrumb.endsWith('OutSystems Exit · wave 3'))!;
check(wave3.breadcrumb === 'OutSystems and Legacy Exit › US mid-market › OutSystems Exit · wave 3', `breadcrumb: ${wave3.breadcrumb}`);
const recipe = JSON.parse(text(await c.callTool({ name: 'get_research_recipe', arguments: { campaign_id: wave3.id } })));
check(recipe.questions.some((q: { key: string }) => q.key === 'runs_outsystems'), 'effective recipe returned');

const added = JSON.parse(text(await c.callTool({ name: 'add_account_to_campaign', arguments: { campaign_id: wave3.id, domain: 'mcp-smoke-lending.example', name: 'MCP Smoke Lending', industry: 'FinTech', employees: 260, country: 'United States' } })));
const saved = JSON.parse(text(await c.callTool({ name: 'save_research_answers', arguments: { account_id: added.account_id, campaign_id: wave3.id, answers: [
  { key: 'runs_outsystems', value: 'Confirmed', quote: 'Our core lending apps are built on OutSystems.', source_url: 'https://mcp-smoke-lending.example/careers', confidence: 90 },
  { key: 'revenue_public', value: '140000000', quote: 'revenue of $140 million', source_url: 'https://press.example/mcp-smoke', confidence: 85 },
  { key: 'migration_intent', value: 'Strong', confidence: 80 },
] } })));
check(saved.saved === 2 && saved.rejected.some((r: string) => /migration_intent: needs a quote/.test(r)), `answers saved; unsourced answer rejected (${JSON.stringify(saved.rejected)})`);
const { data: ans } = await db.from('research_answers').select('author').eq('account_id', added.account_id);
check((ans ?? []).length === 2 && (ans ?? []).every((a) => a.author === 'claude'), 'answers in the CRM are marked by Claude');

const proof = JSON.parse(text(await c.callTool({ name: 'list_proof_items', arguments: { offer: 'OutSystems' } })));
check(proof.length > 0 && !proof.some((p: { code: string }) => p.code === 'PV-A4-01'), 'stale proof PV-A4-01 is not offered to Claude');
check(!proof.some((p: { client_name?: string }) => 'client_name' in p), 'anonymized proof never exposes a client name');

const l = await connect(leadTok);
const denied = await l.callTool({ name: 'save_research_answers', arguments: { account_id: added.account_id, campaign_id: wave3.id, answers: [{ key: 'runs_outsystems', value: 'No', confidence: 50 }] } });
check(Boolean((denied as { isError?: boolean }).isError) && /cannot save research/.test(text(denied)), 'leadership role cannot write via MCP');
await c.close(); await l.close();
await db.from('accounts').delete().eq('id', added.account_id);
await db.from('mcp_tokens').delete().eq('name', 'smoke');
