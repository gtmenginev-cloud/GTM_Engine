import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/session';
import { homeForRoles } from '@/lib/auth/roles';

/** Role-based Home routing (BUILD_PLAN Phase 0). */
export default async function HomeRouter() {
  const user = await requireUser();
  redirect(homeForRoles(user.roles) ?? '/no-access');
}
