-- Local inbound mail. The reserved address does not receive mail.
-- RLS is on with no policies. The server connects as the table owner.

create table if not exists lodge.inbound_addresses (
  account_id bigint primary key references identity.accounts (id) on delete cascade,
  local_part text not null,
  created_at timestamptz not null default now(),
  constraint inbound_addresses_local_part_unique unique (local_part),
  constraint inbound_addresses_local_part_check check (local_part ~ '^u[0-9]+$')
);

create table if not exists lodge.inbound_messages (
  account_id bigint not null references identity.accounts (id) on delete cascade,
  message_id text not null,
  mailbox_id bigint not null references lodge.mailboxes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account_id, message_id)
);

create index if not exists inbound_messages_mailbox_id_idx
  on lodge.inbound_messages (mailbox_id);

alter table lodge.inbound_addresses enable row level security;
alter table lodge.inbound_messages enable row level security;

revoke all on lodge.inbound_addresses from public;
revoke all on lodge.inbound_messages from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on lodge.inbound_addresses from anon, authenticated, service_role;
    revoke all on lodge.inbound_messages from anon, authenticated, service_role;
  end if;
end
$$;
