import { redirect } from 'next/navigation';
import { Logo } from '@/components/shell/Logo';
import { getCurrentUser } from '@/lib/auth/session';
import { serverEnv } from '@/lib/env';
import { parseDomains } from '@/lib/auth/roles';
import { signInWithDevPassword, signInWithGoogle } from './actions';

export const metadata = { title: 'Sign in · GTM Engine' };

const DEV_USERS = ['dev.manager', 'dev.campaigns', 'dev.content', 'dev.seller', 'dev.leadership'];

export default async function LoginPage(props: PageProps<'/login'>) {
  const sp = await props.searchParams;
  const error = typeof sp.error === 'string' ? sp.error : null;
  const next = typeof sp.next === 'string' ? sp.next : '/home';
  if (await getCurrentUser()) redirect('/home');
  const domains = parseDomains(serverEnv.allowedEmailDomain());
  const domain = domains[0];

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card stack" style={{ width: 380, gap: 16, padding: 28 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Logo size={32} />
          <div>
            <div style={{ font: '700 18px var(--font-display)', color: 'var(--color-heading)' }}>GTM Engine</div>
            <div className="muted-sm">Indexnine</div>
          </div>
        </div>
        <p className="muted" style={{ margin: 0 }}>Sign in with your {domains.map((d) => '@' + d).join(' or ')} Google account.</p>
        {error && (
          <div role="alert" className="tag tag--danger" style={{ whiteSpace: 'normal', padding: '8px 10px', lineHeight: '18px' }}>
            {error}
          </div>
        )}
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="btn btn--primary btn--lg" style={{ width: '100%' }}>
            Continue with Google
          </button>
        </form>
        {serverEnv.devLogin() && (
          <details>
            <summary className="muted-sm" style={{ cursor: 'pointer' }}>Developer sign-in (local only, synthetic users)</summary>
            <form action={signInWithDevPassword} className="stack" style={{ gap: 8, marginTop: 10 }}>
              <input type="hidden" name="next" value={next} />
              <label className="stack" style={{ gap: 4, fontSize: 13 }}>
                User
                <select name="email" className="input" defaultValue={`dev.campaigns@${domain}`}>
                  {DEV_USERS.map((u) => (
                    <option key={u} value={`${u}@${domain}`}>{`${u}@${domain}`}</option>
                  ))}
                </select>
              </label>
              <label className="stack" style={{ gap: 4, fontSize: 13 }}>
                Password
                <input name="password" type="password" className="input" defaultValue="devpassword" />
              </label>
              <button type="submit" className="btn btn--secondary">Sign in</button>
            </form>
          </details>
        )}
      </div>
    </main>
  );
}
