-- SUPERSEDED / DO NOT RUN (2026-12-18)
-- The live Sharika Coins wallet is Cloudflare D1 `sharika-production`, not Supabase.
-- See docs/SHARIKA_COIN_WALLET_SOURCE_AUDIT.md for verified architecture.
-- This file is retained only as historical work and intentionally aborts before
-- any schema or data changes so it cannot be accidentally applied.
do $$ begin
  raise exception 'superseded_wallet_source_use_sharika_d1_not_supabase';
end $$;

-- Staging migration: canonical Supabase wallet game receipts + multi-device presence.
-- Apply only to an isolated Supabase staging project after review. Not applied automatically.

create table if not exists public.sharika_game_wallet_requests (
  user_id uuid not null references public.sharika_users(user_id) on delete cascade,
  request_id uuid not null,
  game_slug text not null check (game_slug in
    ('star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion','star-777-pro')),
  action text not null check (action in ('debit','refund','payout')),
  amount bigint not null check (amount > 0),
  round_id text not null check (char_length(round_id) between 1 and 128),
  balance_after bigint not null check (balance_after >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id,request_id)
);
alter table public.sharika_game_wallet_requests enable row level security;

create table if not exists public.sharika_presence_sessions (
  user_id uuid not null references public.sharika_users(user_id) on delete cascade,
  session_id uuid not null,
  room_id text references public.sharika_rooms(id) on delete set null,
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id,session_id)
);
create index if not exists sharika_presence_live_user_idx
  on public.sharika_presence_sessions(user_id,expires_at desc);
alter table public.sharika_presence_sessions enable row level security;

create or replace function public.sharika_game_wallet_delta(
  p_user_id uuid,
  p_game_slug text,
  p_action text,
  p_amount bigint,
  p_round_id text,
  p_request_id uuid
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_delta bigint;
  v_balance bigint;
  v_old public.sharika_game_wallet_requests%rowtype;
begin
  if p_user_id is null or p_request_id is null
    or p_game_slug is null or p_action is null or p_round_id is null
    or p_game_slug not in ('star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion','star-777-pro')
    or p_action not in ('debit','refund','payout')
    or p_amount is null or p_amount < 1 or p_amount > 1000000000
    or nullif(btrim(p_round_id),'') is null or char_length(p_round_id) > 128 then
    raise exception 'invalid_game_wallet_request';
  end if;
  v_delta := case when p_action = 'debit' then -p_amount else p_amount end;

  perform 1 from public.sharika_users
    where user_id=p_user_id and status='active' for update;
  if not found then raise exception 'user_unavailable'; end if;

  select * into v_old from public.sharika_game_wallet_requests
    where user_id=p_user_id and request_id=p_request_id;
  if found then
    if v_old.game_slug<>p_game_slug or v_old.action<>p_action
      or v_old.amount<>p_amount or v_old.round_id<>p_round_id then
      raise exception 'idempotency_conflict';
    end if;
    return jsonb_build_object('ok',true,'replayed',true,
      'coins',v_old.balance_after,'game',v_old.game_slug,
      'action',v_old.action,'round_id',v_old.round_id,'request_id',p_request_id);
  end if;

  update public.sharika_users
    set coins=coins+v_delta,updated_at=now()
    where user_id=p_user_id
      and (coins::numeric+v_delta::numeric) between 0 and 9223372036854775807
    returning coins into v_balance;
  if not found then raise exception 'insufficient_balance_or_overflow'; end if;

  insert into public.sharika_wallet_ledger
    (user_id,currency,delta,balance_after,reason,ref_id,request_id)
    values (p_user_id,'coins',v_delta,v_balance,
      'game_'||p_action,p_game_slug||':'||p_round_id,p_request_id);
  insert into public.sharika_game_wallet_requests
    (user_id,request_id,game_slug,action,amount,round_id,balance_after)
    values (p_user_id,p_request_id,p_game_slug,p_action,p_amount,p_round_id,v_balance);

  return jsonb_build_object('ok',true,'replayed',false,'coins',v_balance,
    'game',p_game_slug,'action',p_action,'round_id',p_round_id,'request_id',p_request_id);
end;
$$;
revoke all on function public.sharika_game_wallet_delta(uuid,text,text,bigint,text,uuid)
  from public,anon,authenticated;
grant execute on function public.sharika_game_wallet_delta(uuid,text,text,bigint,text,uuid)
  to service_role;
