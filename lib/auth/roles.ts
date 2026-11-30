/** Roles from DATA_MODEL.md `user_roles`. Pure module: safe on client and server. */
export const ROLES = ['admin', 'manager', 'campaigns', 'content', 'design', 'seller', 'leadership', 'contributor'] as const;
export type Role = (typeof ROLES)[number];

export const HOME_BY_ROLE: Record<Exclude<Role, 'contributor' | 'admin'>, string> = {
  manager: '/home/manager',
  campaigns: '/home/campaign',
  content: '/home/content',
  design: '/home/content',
  seller: '/home/seller',
  leadership: '/home/leadership',
};

/** First match wins: Neeraj (manager + admin) lands on the Manager Home, Mauli (campaigns + admin) on the Campaign Home. */
const HOME_PRIORITY = ['manager', 'campaigns', 'content', 'design', 'seller', 'leadership'] as const;

export function homeForRoles(roles: readonly Role[]): string | null {
  for (const r of HOME_PRIORITY) if (roles.includes(r)) return HOME_BY_ROLE[r];
  if (roles.includes('admin')) return HOME_BY_ROLE.manager;
  return null; // contributors and users without a role have no app Home
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin',
  manager: 'Marketing manager',
  campaigns: 'Campaigns and data',
  content: 'Content and search',
  design: 'Design',
  seller: 'Sales and accounts',
  leadership: 'Leadership',
  contributor: 'Contributor',
};

export const can = {
  seeCosts: (roles: readonly Role[]) => roles.includes('admin'),
  operate: (roles: readonly Role[]) => roles.some((r) => r === 'admin' || r === 'manager' || r === 'campaigns' || r === 'content'),
  turnKillSwitchOff: (roles: readonly Role[]) => roles.includes('admin') || roles.includes('manager'),
  isMember: (roles: readonly Role[]) => roles.some((r) => r !== 'contributor'),
};

/** Splits a comma-separated allowed-domain setting ("indexnine.com,gmail.com"). */
export function parseDomains(domains: string): string[] {
  return domains.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
}

export function isAllowedEmail(email: string | null | undefined, domains: string): boolean {
  if (!email) return false;
  const at = email.lastIndexOf('@');
  return at > 0 && parseDomains(domains).includes(email.slice(at + 1).toLowerCase());
}
