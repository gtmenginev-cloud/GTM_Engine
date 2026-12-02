import 'server-only';
import { createClient } from '@/lib/db/server';

/** The platform's kill switch. If it cannot be read, it counts as on. */
export async function readKillSwitch(): Promise<boolean> {
  const db = await createClient();
  const { data, error } = await db.from('system_state').select('kill_switch').maybeSingle();
  return error ? true : Boolean(data?.kill_switch);
}
