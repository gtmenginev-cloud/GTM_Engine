import { InboxView } from '@/components/inbox/InboxView';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { loadInbox } from '@/lib/inbox/load';

export const metadata = { title: 'Inbox · GTM Engine' };

export default async function InboxPage(props: PageProps<'/inbox'>) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const items = await loadInbox(await createClient(), user.id);
  return <InboxView items={items} selected={typeof sp.item === 'string' ? sp.item : null} mockMail={process.env.MAIL_PROVIDER === 'mock'} testMailbox={process.env.TEST_RECIPIENT_MAILBOX ?? null} />;
}
