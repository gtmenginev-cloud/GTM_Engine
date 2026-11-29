/** BUILD_PLAN Phase 3: KPI panel numbers match SQL counts over events (same query as tests/kpi.sql). */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { loadKpi } from '../../lib/kpi/funnel';

process.loadEnvFile?.('.env.local');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

test('KPI panel equals SQL counts over events', async () => {
  const out = execFileSync('scripts/psql-local.sh', ['-tA', '-F', ','], { encoding: 'utf8', input: readFileSync('tests/kpi.sql', 'utf8') });
  const sql = Object.fromEntries(out.trim().split('\n').filter(Boolean).map((l) => { const [k, b, c] = l.split(','); return [k, { b: Number(b), c: Number(c) }]; }));
  const k = await loadKpi(db);
  for (const kind of Object.keys(k.baseline.counts)) {
    assert.equal(k.baseline.counts[kind], sql[kind]?.b ?? 0, `${kind} baseline`);
    assert.equal(k.current.counts[kind], sql[kind]?.c ?? 0, `${kind} current`);
  }
});
