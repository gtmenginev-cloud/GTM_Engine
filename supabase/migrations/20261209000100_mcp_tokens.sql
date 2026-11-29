-- Per-user tokens for the Claude custom connector (ARCHITECTURE.md "The MCP server authenticates every call").
-- Only a SHA-256 hash is stored; the token is shown once when created.
create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Claude',
  token_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.mcp_tokens enable row level security;
revoke all on public.mcp_tokens from anon;
create policy "mcp_tokens: own read" on public.mcp_tokens for select to authenticated using (user_id = auth.uid());
create policy "mcp_tokens: own revoke" on public.mcp_tokens for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch_updated_at before update on public.mcp_tokens for each row execute function app.touch_updated_at();
