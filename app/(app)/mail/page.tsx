import { redirect } from 'next/navigation';
import { EmailChat } from '@/components/mail/EmailChat';
import { PageFrame } from '@/components/shell/PageFrame';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { DEFAULT_CHAT_LABEL } from '@/lib/mail/inbox-query';

export default async function MailPage() {
  const user = await requireUser();
  if (!can.operate(user.roles)) redirect('/home');
  return (
    <PageFrame>
      <EmailChat label={process.env.GMAIL_CHAT_LABEL?.trim() || DEFAULT_CHAT_LABEL} />
    </PageFrame>
  );
}
