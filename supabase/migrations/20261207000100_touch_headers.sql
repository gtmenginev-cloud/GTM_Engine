-- Our own RFC Message-ID (providers do not return it), the address actually delivered to (test mailbox during
-- the hackathon), and which provider sent it.
alter table public.touches add column rfc_message_id text;
alter table public.touches add column delivered_to text;
alter table public.touches add column provider text check (provider in ('gmail','graph','mock'));
alter table public.replies add column needs_review boolean not null default false;
alter table public.replies add column classified_by text check (classified_by in ('rule','llm','human'));
