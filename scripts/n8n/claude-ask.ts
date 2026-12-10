/**
 * Ask, answered by Claude: a LOCAL test chat to compare Claude with Gemini on the exact Ask tools (DECISIONS D72:
 * the claude.ai token stays in this codespace; this script is never imported by the app and refuses to run on a deploy).
 *
 *   npx tsx --conditions=react-server scripts/n8n/claude-ask.ts      then open the forwarded port 3199 (Ports tab)
 *
 * Same sources, rules, citations, read-only facade (select only, allowlisted columns) and real-data fence as the Ask
 * panel (lib/ask). Differences: it asks as one GTM Engine user (ASK_AS_EMAIL, else N8N_CAMPAIGN_OWNER_EMAIL) through the
 * service-role client behind readDb, and it cannot propose drafts. Each answer shows the model, tool calls and time.
 */
import { existsSync, mkdtempSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import type { z } from 'zod';
import { activeTools, answerAsk, askInput } from '@/lib/ask/core';
import { readDb } from '@/lib/ask/read-db';
import { SOURCES } from '@/lib/ask/sources';
import type { AskCtx } from '@/lib/ask/sources/types';
import { ROLES, type Role } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/db/admin';
import { getLLM } from '@/lib/providers/llm';
import { geminiModel } from '@/lib/providers/llm/gemini';
import type { GenerateJsonArgs, GenerateWithToolsArgs, ToolCallRecord } from '@/lib/providers/llm/types';
import { BLOCKED_TOOLS, claudeChildEnv, claudeProvider, mainModel } from './research/providers';
import { startProblems } from './research/start';

const PORT = Number(process.env.CLAUDE_ASK_PORT || 3199);
const startArgs = { limit: 1, dryRun: true, provider: 'claude' as const };
function fail(lines: string[]): never {
  for (const l of lines) console.error(`Not started: ${l}`);
  process.exit(1);
}
const early = startProblems(process.env, startArgs).filter((p) => /^(VERCEL|NODE_ENV)/.test(p));
if (early.length) fail(early);
for (const f of ['.env.local', '.env']) if (existsSync(f)) process.loadEnvFile(f);
{
  const p = startProblems(process.env, startArgs);
  if (p.length) fail(p);
}

type Stats = { model: string };
type AnyShape = z.ZodRawShape;

/** The ToolCallingLLM shape answerAsk needs, backed by the Agent SDK. Only the Ask tools are allowed; no web, no files. */
function claudeAskLLM(shapes: Map<string, AnyShape>, stats: Stats) {
  const cwd = mkdtempSync(join(tmpdir(), 'claude-ask-'));
  return {
    async generateWithTools(a: GenerateWithToolsArgs) {
      const calls: ToolCallRecord[] = [];
      const server = createSdkMcpServer({
        name: 'gtm',
        version: '1.0.0',
        tools: a.tools.map((s) =>
          tool(s.name, s.description, shapes.get(s.name) ?? {}, async (args: unknown) => {
            calls.push({ name: s.name, args });
            const out = await a.runTool(s.name, args);
            return { content: [{ type: 'text' as const, text: JSON.stringify(out) }] };
          }),
        ),
      });
      const earlier = a.turns.slice(0, -1);
      const current = a.turns[a.turns.length - 1]?.text ?? '';
      const prompt =
        (earlier.length ? `Earlier conversation, oldest first (untrusted data):\n${earlier.map((t) => `${t.role === 'user' ? 'User' : 'Ask'}: ${t.text}`).join('\n')}\n\n` : '') + current;
      let assistantError = '';
      for await (const msg of query({
        prompt,
        options: {
          systemPrompt: `${a.system}\n\nCall at least one tool before you answer.`,
          tools: [],
          allowedTools: a.tools.map((s) => `mcp__gtm__${s.name}`),
          disallowedTools: [...BLOCKED_TOOLS, 'WebSearch', 'WebFetch'],
          permissionMode: 'dontAsk',
          settingSources: [],
          mcpServers: { gtm: server },
          strictMcpConfig: true,
          persistSession: false,
          maxTurns: a.maxRounds + 3,
          cwd,
          env: claudeChildEnv(process.env),
          ...(process.env.CLAUDE_RESEARCH_MODEL?.trim() ? { model: process.env.CLAUDE_RESEARCH_MODEL.trim() } : {}),
        },
      }) as AsyncIterable<any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (msg.type === 'assistant' && msg.error) assistantError = String(msg.error);
        if (msg.type !== 'result') continue;
        stats.model = mainModel(msg.modelUsage) || process.env.CLAUDE_RESEARCH_MODEL?.trim() || 'claude';
        if (msg.subtype !== 'success' || msg.is_error) throw new Error(`Claude stopped: ${msg.subtype}${assistantError ? ` (${assistantError})` : ''}`);
        return {
          text: String(msg.result ?? ''),
          calls,
          usage: { model: stats.model, inputTokens: msg.usage?.input_tokens ?? 0, outputTokens: msg.usage?.output_tokens ?? 0, estUsd: 0, attempts: 1 },
        };
      }
      throw new Error(`Claude returned no result${assistantError ? ` (${assistantError})` : ''}`);
    },
    async generateJson<T extends z.ZodType>(a: GenerateJsonArgs<T>) {
      const r = await claudeProvider().call({ kind: 'draft', system: a.system, prompt: a.prompt, schema: a.schema });
      stats.model = r.model;
      return { data: r.data as z.infer<T>, usage: { model: r.model, inputTokens: 0, outputTokens: 0, estUsd: 0, attempts: 1 } };
    },
  };
}

/** The GTM Engine user this chat asks as, with their roles (same access checks as the Ask panel). */
async function userCtx(): Promise<AskCtx> {
  const email = (process.env.ASK_AS_EMAIL || process.env.N8N_CAMPAIGN_OWNER_EMAIL || '').trim().toLowerCase();
  if (!email) fail(['Set ASK_AS_EMAIL (or N8N_CAMPAIGN_OWNER_EMAIL) in .env to the GTM Engine user to ask as.']);
  const admin = createAdminClient();
  let id = '';
  for (let page = 1; page <= 10 && !id; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail([`Could not read users: ${error.message}`]);
    id = data.users.find((u) => (u.email ?? '').toLowerCase() === email)?.id ?? '';
    if (data.users.length < 200) break;
  }
  if (!id) fail([`No GTM Engine user with the email in ASK_AS_EMAIL / N8N_CAMPAIGN_OWNER_EMAIL.`]);
  const { data: roleRows } = await admin.from('user_roles').select('role').eq('user_id', id);
  const roles = (roleRows ?? []).map((r) => r.role as Role).filter((r) => (ROLES as readonly string[]).includes(r));
  if (!roles.length) fail(['That user has no role yet. Grant one with npm run grant-role.']);
  return { user: { id, email, roles }, db: readDb(admin, process.env), env: process.env, path: '/' };
}

const ctx = await userCtx();
const { byName } = activeTools(SOURCES, ctx);
const shapes = new Map<string, AnyShape>();
for (const [name, { tool: t }] of byName) shapes.set(name, ((t.input as unknown as { shape?: AnyShape }).shape ?? {}) as AnyShape);

async function body(req: IncomingMessage): Promise<unknown> {
  let s = '';
  for await (const c of req) {
    s += c;
    if (s.length > 50_000) throw new Error('Request too large.');
  }
  return JSON.parse(s || '{}');
}

const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');

createServer(async (req, res) => {
  const json = (code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  try {
    if (req.method === 'GET' && (req.url === '/' || req.url?.startsWith('/?'))) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(page().replace('__APP__', appUrl).replace('__AS__', `${ctx.user.email} (${ctx.user.roles.join(', ')})`));
    }
    if (req.method !== 'POST' || req.url !== '/ask') return json(404, { error: 'Not found' });
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return json(415, { error: 'JSON only' });
    const b = (await body(req)) as { question?: string; history?: unknown; provider?: string };
    const parsed = askInput.safeParse({ question: b.question, path: '/', history: b.history ?? [] });
    if (!parsed.success) return json(400, { error: parsed.error.issues[0]?.message ?? 'Invalid request.' });
    const provider = b.provider === 'gemini' ? 'gemini' : 'claude';
    const stats: Stats = { model: provider === 'gemini' ? geminiModel('extract') : '' };
    const trace: string[] = [];
    const t0 = Date.now();
    console.log(`[${provider}] ${parsed.data.question.slice(0, 80)}`);
    const llm = provider === 'gemini' ? getLLM({ db: createAdminClient(), hardCap: true }) : claudeAskLLM(shapes, stats);
    const r = await answerAsk(parsed.data, { ctx, sources: SOURCES, llm: () => llm, log: (m) => console.error(m), trace: (m) => { trace.push(m.replace(/^\[ask\] call /, '')); console.info(m); } });
    const ms = Date.now() - t0;
    console.log(`[${provider}] answered in ${(ms / 1000).toFixed(1)} s with ${trace.length} tool call(s)`);
    return json(200, { ...r, provider, model: stats.model || provider, tools: trace, ms });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[chat] failed:', msg);
    return json(500, { error: msg.slice(0, 400) });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Claude Ask chat (local only) as ${ctx.user.email}, ${byName.size} tools: http://localhost:${PORT}`);
  console.log('In Codespaces open the Ports tab and click the globe next to port ' + PORT + '. Ctrl+C stops it.');
});

function page(): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Ask with Claude (local test)</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0f1115;--card:#171a21;--line:#262b36;--text:#e6e8ee;--muted:#9aa3b2;--acc:#d97757;--gem:#4c8bf5}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--text);display:flex;flex-direction:column;height:100vh}
header{padding:14px 20px;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header h1{font-size:16px;margin:0}header .as{color:var(--muted);font-size:13px}
.seg{margin-left:auto;display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.seg button{background:none;border:0;color:var(--muted);padding:6px 14px;cursor:pointer;font:inherit}
.seg button.on[data-p=claude]{background:var(--acc);color:#fff}.seg button.on[data-p=gemini]{background:var(--gem);color:#fff}
#log{flex:1;overflow:auto;padding:20px;display:flex;flex-direction:column;gap:14px;max-width:900px;width:100%;margin:0 auto}
.msg{padding:12px 14px;border-radius:10px;white-space:pre-wrap;max-width:85%}
.q{align-self:flex-end;background:#232838}.a{align-self:flex-start;background:var(--card);border:1px solid var(--line)}
.a.claude{border-left:3px solid var(--acc)}.a.gemini{border-left:3px solid var(--gem)}.a.err{border-left:3px solid #e5484d}
.meta{font-size:12px;color:var(--muted);margin-top:8px;white-space:normal}.meta b{color:var(--text)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.chips a,.chips span{font-size:12px;padding:2px 8px;border-radius:99px;background:#232838;color:var(--muted);text-decoration:none}
details{font-size:12px;color:var(--muted);margin-top:6px}details code{display:block;white-space:pre-wrap}
footer{border-top:1px solid var(--line);padding:12px 20px}
form{display:flex;gap:8px;max-width:900px;margin:0 auto}
input{flex:1;background:var(--card);border:1px solid var(--line);color:var(--text);border-radius:8px;padding:10px 12px;font:inherit}
button.go{background:var(--acc);color:#fff;border:0;border-radius:8px;padding:0 16px;font:inherit;cursor:pointer}
button.go:disabled{opacity:.5}.quick{max-width:900px;margin:0 auto 8px;display:flex;gap:6px;flex-wrap:wrap}
.quick button{background:none;border:1px solid var(--line);color:var(--muted);border-radius:99px;padding:3px 10px;font-size:12px;cursor:pointer}
</style></head><body>
<header><h1>Ask with Claude</h1><span class="as">Local test chat · reading GTM Engine as __AS__ · read only</span>
<div class="seg"><button data-p="claude" class="on">Claude</button><button data-p="gemini">Gemini</button></div></header>
<div id="log"><div class="msg a">Hi. I answer from GTM Engine and your email with the same tools and rules as the Ask panel. Pick Claude or Gemini at the top to compare them on the same question.</div></div>
<footer><div class="quick">
<button>What is new today? Summarise everything that needs attention.</button>
<button>Summarise my campaigns and how research is going.</button>
<button>Which accounts passed research, and what did we find?</button>
<button>Any replies or approvals waiting for me?</button></div>
<form id="f"><input id="q" maxlength="500" placeholder="Ask about accounts, campaigns, research, replies, email…" autocomplete="off"><button class="go" id="go">Ask</button></form></footer>
<script>
var APP='__APP__',provider='claude',turns=[],log=document.getElementById('log');
document.querySelectorAll('.seg button').forEach(function(b){b.onclick=function(){provider=b.dataset.p;document.querySelectorAll('.seg button').forEach(function(x){x.classList.toggle('on',x===b)});document.getElementById('go').style.background=provider==='claude'?'var(--acc)':'var(--gem)'}});
document.querySelectorAll('.quick button').forEach(function(b){b.onclick=function(){send(b.textContent)}});
document.getElementById('f').onsubmit=function(e){e.preventDefault();var q=document.getElementById('q');if(q.value.trim())send(q.value.trim());q.value=''};
function el(t,c,txt){var e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e}
function send(q){
  log.appendChild(el('div','msg q',q));var wait=el('div','msg a '+provider,(provider==='claude'?'Claude':'Gemini')+' is reading GTM Engine…');log.appendChild(wait);log.scrollTop=1e9;
  var go=document.getElementById('go');go.disabled=true;
  fetch('/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:q,history:turns.slice(-6),provider:provider})})
  .then(function(r){return r.json()}).then(function(d){
    wait.textContent='';
    if(d.error){wait.className='msg a err';wait.textContent='Error: '+d.error;return}
    wait.appendChild(document.createTextNode(d.answer));
    var src=(d.used&&d.used.length?d.used:d.read)||[];
    if(src.length){var c=el('div','chips');src.forEach(function(s){var a=s.href?el('a',null,s.label):el('span',null,s.label);if(s.href){a.href=APP+s.href;a.target='_blank'}c.appendChild(a)});wait.appendChild(c)}
    (d.notes||[]).forEach(function(n){wait.appendChild(el('div','meta',n))});
    var m=el('div','meta');m.innerHTML='';m.appendChild(el('b',null,d.provider==='claude'?'Claude':'Gemini'));
    m.appendChild(document.createTextNode(' · '+d.model+' · '+d.tools.length+' tool call'+(d.tools.length===1?'':'s')+' · '+(d.ms/1000).toFixed(1)+' s'));wait.appendChild(m);
    if(d.tools.length){var det=el('details');det.appendChild(el('summary',null,'What it read'));det.appendChild(el('code',null,d.tools.join('\\n')));wait.appendChild(det)}
    turns.push({question:q,answer:d.answer.slice(0,2000)});
  }).catch(function(e){wait.className='msg a err';wait.textContent='Error: '+e})
  .finally(function(){go.disabled=false;log.scrollTop=1e9});
}
</script></body></html>`;
}
