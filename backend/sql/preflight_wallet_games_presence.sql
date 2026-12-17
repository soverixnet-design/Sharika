-- SUPERSEDED / DO NOT RUN (2026-12-18)
-- The live Sharika Coins wallet is Cloudflare D1 `sharika-production`, not Supabase.
-- See docs/SHARIKA_COIN_WALLET_SOURCE_AUDIT.md for verified architecture.
-- This file is retained only as historical work and intentionally aborts before
-- any schema or data changes so it cannot be accidentally applied.
do $$ begin
  raise exception 'superseded_wallet_source_use_sharika_d1_not_supabase';
end $$;

-- Read-only preflight for 20261218_wallet_games_presence.sql.
-- Run against an isolated Supabase staging database BEFORE applying the migration.
-- This script makes no schema or data changes.

do $$
declare
  missing text[] := array[]::text[];
  actual_type text;
  has_ledger_unique boolean;
begin
  if to_regclass('public.sharika_users') is null then
    missing := array_append(missing, 'public.sharika_users');
  end if;
  if to_regclass('public.sharika_rooms') is null then
    missing := array_append(missing, 'public.sharika_rooms');
  end if;
  if to_regclass('public.sharika_wallet_ledger') is null then
    missing := array_append(missing, 'public.sharika_wallet_ledger');
  end if;
  if to_regclass('auth.users') is null then
    missing := array_append(missing, 'auth.users');
  end if;
  if array_length(missing, 1) is not null then
    raise exception 'wallet_presence_preflight_missing_relations: %', array_to_string(missing, ', ');
  end if;

  select data_type into actual_type
    from information_schema.columns
    where table_schema='public' and table_name='sharika_users' and column_name='user_id';
  if actual_type is distinct from 'uuid' then
    raise exception 'wallet_presence_preflight_expected sharika_users.user_id uuid, got %', actual_type;
  end if;

  select data_type into actual_type
    from information_schema.columns
    where table_schema='public' and table_name='sharika_users' and column_name='coins';
  if actual_type is distinct from 'bigint' then
    raise exception 'wallet_presence_preflight_expected sharika_users.coins bigint, got %', actual_type;
  end if;

  select data_type into actual_type
    from information_schema.columns
    where table_schema='public' and table_name='sharika_users' and column_name='status';
  if actual_type is distinct from 'text' then
    raise exception 'wallet_presence_preflight_expected sharika_users.status text, got %', actual_type;
  end if;

  select data_type into actual_type
    from information_schema.columns
    where table_schema='public' and table_name='sharika_rooms' and column_name='id';
  if actual_type is distinct from 'text' then
    raise exception 'wallet_presence_preflight_expected sharika_rooms.id text, got %', actual_type;
  end if;

  select bool_or(
    (select array_agg(a.attname order by k.ordinality)
       from unnest(c.conkey) with ordinality as k(attnum, ordinality)
       join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum)
      = array['user_id','currency','request_id']::name[]
  ) into has_ledger_unique
  from pg_constraint c
  where c.conrelid='public.sharika_wallet_ledger'::regclass
    and c.contype in ('u','p');
  if has_ledger_unique is distinct from true then
    raise exception 'wallet_presence_preflight_missing_unique_ledger_key(user_id,currency,request_id)';
  end if;

  if not exists (select 1 from pg_roles where rolname='service_role') then
    raise exception 'wallet_presence_preflight_missing_supabase_service_role';
  end if;
end;
$$;

select 'wallet_games_presence_preflight_ok' as result;
