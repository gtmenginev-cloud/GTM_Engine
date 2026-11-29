import { getCurrentUser } from '@/lib/auth/session';

export default async function NoAccess() {
  const user = await getCurrentUser();
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card stack" style={{ maxWidth: 440, gap: 12, padding: 28 }}>
        <h1 className="section-title">No role yet</h1>
        <p className="muted" style={{ margin: 0 }}>
          {user ? `You are signed in as ${user.email}, ` : 'You are signed in, '}but an admin has not given you a role in GTM Engine yet. Ask an admin to run
          <code> npm run grant-role -- {user?.email ?? 'you@indexnine.com'} campaigns</code> or add you in Admin.
        </p>
        <form action="/auth/signout" method="post">
          <button className="btn btn--secondary" type="submit">Sign out</button>
        </form>
      </div>
    </main>
  );
}
