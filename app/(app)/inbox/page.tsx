import { InboxView } from '@/components/inbox/InboxView';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { loadInbox } from '@/lib/inbox/load';

export const metadata = { title: 'Inbox · GTM Engine' };

export default async function InboxPage(props: PageProps<'/inbox'>) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const items = await loadInbox(await createClient(), user.id);
  // ?cohort=(n8n) narrows the list to one cohort label, e.g. the drafts from the n8n bridge.
  const cohort = typeof sp.cohort === 'string' && sp.cohort.trim() ? sp.cohort.trim().slice(0, 80) : null;
  return <InboxView items={items} selected={typeof sp.item === 'string' ? sp.item : null} cohort={cohort} mockMail={process.env.MAIL_PROVIDER === 'mock'} testMailbox={process.env.TEST_RECIPIENT_MAILBOX ?? null} />;
}
