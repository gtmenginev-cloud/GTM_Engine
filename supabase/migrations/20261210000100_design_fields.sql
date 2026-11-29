-- Fields the designs show: a campaign "Review" status (waiting for launch approval) and a short source label on
-- research answers ("Job posts", "Press release") shown under each value in the research table.
alter table public.campaigns drop constraint campaigns_status_check;
alter table public.campaigns add constraint campaigns_status_check check (status in ('draft','review','active','paused','done'));
alter table public.research_answers add column source_label text;
alter table public.campaigns add column channels text;
grant select (source_label) on public.research_answers to authenticated;
