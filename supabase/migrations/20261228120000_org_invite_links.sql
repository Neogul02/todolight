-- 초대 링크·초대 코드 — 받은 사람이 수락 대기 없이 바로 조직에 들어온다
--
-- 코드 하나가 링크이기도 하다(`/join/<code>`). 조직마다 살아 있는 코드는 **하나**(org_id가 기본 키)라
-- 새로 만들면 옛 코드가 그 자리에서 죽는다 — 새어 나간 링크를 막는 길이 그것이다.
--
-- 코드는 서버가 만든다(lib/invite-code.ts, 헷갈리는 글자를 뺀 31자 중 8자 ≈ 8500억 가지). 7일 뒤 끝난다.
-- 읽기·쓰기 모두 service_role만 한다. 정책을 두지 않은 것은 의도다: 코드는 초대 권한 그 자체라
-- 팀원에게도 보이면 안 된다(초대는 방장·관리자만 한다).

create table if not exists public.org_invite_links (
  org_id      uuid primary key references public.organizations(id) on delete cascade,
  code        text not null unique check (code ~ '^[A-Z2-9]{8}$'),
  created_by  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

alter table public.org_invite_links enable row level security;
revoke all on table public.org_invite_links from anon, authenticated;
grant select, insert, update, delete on table public.org_invite_links to service_role;

-- 코드로 들어가기 — 확인과 가입이 한 트랜잭션이다. 나눠 보내면 마지막 한 자리에 여럿이 동시에 들어온다.
--
-- 무료 한도(조직 인원 · 내가 속한 조직 수)는 lib/pro.ts가 갖고 있어서 파라미터로 받는다.
-- 잠그는 순서는 사람 → 조직이고, 조직을 잠근 뒤 코드를 다시 읽는다(기다리는 동안 꺼졌을 수 있다).
create or replace function public.join_org_by_code(
  p_code text,
  p_actor uuid,
  p_seat_limit int,
  p_org_limit int
)
returns table (org_id uuid, joined boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org   uuid;
  v_owner uuid;
  v_email text;
  v_seats int;
begin
  select l.org_id into v_org
  from public.org_invite_links l
  where l.code = p_code and l.expires_at > now();
  if v_org is null then
    raise exception 'INVITE_LINK_INVALID';
  end if;

  -- 같은 사람이 코드 두 개를 동시에 넣어 조직 수 한도를 넘지 못하게
  perform pg_advisory_xact_lock(hashtextextended('join:' || p_actor::text, 0));

  select o.owner_id into v_owner from public.organizations o where o.id = v_org for update;
  if v_owner is null or not exists (
    select 1 from public.org_invite_links l
    where l.org_id = v_org and l.code = p_code and l.expires_at > now()
  ) then
    raise exception 'INVITE_LINK_INVALID';
  end if;

  -- 이미 멤버면 그대로 성공이다 — 링크를 두 번 눌러도 에러가 아니다
  if exists (
    select 1 from public.org_members m where m.org_id = v_org and m.user_id = p_actor
  ) then
    return query select v_org, false;
    return;
  end if;

  if not exists (
    select 1 from public.pro_subscriptions s where s.user_id = p_actor and s.expires_at > now()
  ) and (
    select count(*) from public.org_members m where m.user_id = p_actor
  ) >= p_org_limit then
    raise exception 'ORG_LIMIT';
  end if;

  select lower(p.email) into v_email from public.profiles p where p.id = p_actor;

  -- 자리는 멤버 + 대기 중 초대. 나에게 온 초대는 내 자리이므로 빼고 센다
  if not exists (
    select 1 from public.pro_subscriptions s where s.user_id = v_owner and s.expires_at > now()
  ) then
    select (select count(*) from public.org_members m where m.org_id = v_org)
         + (select count(*) from public.org_invites i
            where i.org_id = v_org and i.status = 'pending'
              and i.invitee_id is distinct from p_actor
              and (i.email is null or v_email is null or lower(i.email) <> v_email))
      into v_seats;
    if v_seats >= p_seat_limit then
      raise exception 'SEATS_FULL';
    end if;
  end if;

  -- 같은 순간에 초대장으로 먼저 들어왔으면(respondToInvite는 이 잠금을 모른다) 이미 멤버인 것과 같다
  insert into public.org_members (org_id, user_id, role)
  values (v_org, p_actor, 'member')
  on conflict on constraint org_members_org_id_user_id_key do nothing;
  joined := found;

  -- 따로 받아 둔 초대장이 있으면 같이 정리한다 — 들어온 뒤에도 "받은 초대"에 남으면 헷갈린다
  update public.org_invites i
  set status = 'accepted', responded_at = now()
  where i.org_id = v_org and i.status = 'pending'
    and (i.invitee_id = p_actor or lower(i.email) = v_email);

  org_id := v_org;
  return next;
end;
$$;

-- actor를 파라미터로 믿는 함수다 — 클라이언트가 직접 부르면 남을 아무 조직에나 넣을 수 있다
revoke all on function public.join_org_by_code(text, uuid, int, int) from public, anon, authenticated;
grant execute on function public.join_org_by_code(text, uuid, int, int) to service_role;
