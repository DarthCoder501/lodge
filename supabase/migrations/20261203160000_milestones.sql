-- One row per recognized message. The application row still keeps the latest stage.

create table if not exists lodge.milestones (
  id bigint generated always as identity primary key,
  account_id bigint not null references identity.accounts (id) on delete cascade,
  application_id bigint not null references lodge.applications (id) on delete cascade,
  mailbox_id bigint not null references lodge.mailboxes (id) on delete cascade,
  message_id text not null,
  kind text not null,
  stated_round integer,
  label text,
  repeat_existing boolean not null default false,
  occurred_at timestamptz not null,
  constraint milestones_kind_check check (
    kind in (
      'submitted',
      'oa',
      'interview',
      'onsite',
      'superday',
      'final',
      'offer',
      'rejected'
    )
  ),
  constraint milestones_label_check check (
    label is null or label in ('interview', 'onsite', 'superday', 'final')
  ),
  constraint milestones_message_unique unique (mailbox_id, message_id)
);

create index if not exists milestones_application_id_idx
  on lodge.milestones (application_id);

alter table lodge.milestones enable row level security;

revoke all on lodge.milestones from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on lodge.milestones from anon, authenticated, service_role;
  end if;
end
$$;
