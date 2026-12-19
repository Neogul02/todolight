-- @아이디 — 이메일 없이 사람을 가리키는 이름표.
--
-- 초대는 지금까지 이메일 한 줄에 걸려 있었다. 그런데 애플 로그인은 이메일을 가려 릴레이 주소
-- (…@privaterelay.appleid.com)만 주므로, 그 사람은 자기 주소를 알려 줄 수도 없고 초대를 받을 수도
-- 없다. 표시 이름(닉네임)은 겹치고 바뀌어서 "누구에게 보낼지"를 정할 수 없다 — 그래서 겹치지 않는
-- 아이디를 따로 둔다.
--
-- 규칙: 영문 소문자·숫자·`_`·`.`, 3~20자, 첫 글자는 영문·숫자. 저장할 때 이미 소문자라서
-- 유니크 인덱스에 lower()가 필요 없다.

alter table public.profiles
  add column if not exists handle text;

alter table public.profiles
  drop constraint if exists profiles_handle_format;
alter table public.profiles
  add constraint profiles_handle_format check (handle ~ '^[a-z0-9][a-z0-9_.]{2,19}$');

create unique index if not exists profiles_handle_uniq on public.profiles (handle);

-- 초대: 이메일 대신 사람(invitee_id)을 가리킬 수 있다. 둘 중 하나는 있어야 한다.
-- 이메일 초대라도 그 주소로 가입한 사람이 있으면 서버가 invitee_id를 같이 채운다 —
-- 같은 사람에게 이메일·아이디로 두 번 초대가 가지 않게(아래 부분 유니크 인덱스).
alter table public.org_invites
  add column if not exists invitee_id uuid references public.profiles(id) on delete cascade;

alter table public.org_invites
  alter column email drop not null;

alter table public.org_invites
  drop constraint if exists org_invites_target;
alter table public.org_invites
  add constraint org_invites_target check (email is not null or invitee_id is not null);

create unique index if not exists org_invites_pending_invitee_uniq
  on public.org_invites (org_id, invitee_id)
  where status = 'pending' and invitee_id is not null;

create index if not exists org_invites_invitee_pending_idx
  on public.org_invites (invitee_id)
  where status = 'pending';

-- 받은 사람이 자기 초대를 실시간으로 볼 수 있게 — 이메일 비교에 아이디 초대를 더한다.
-- 서브쿼리 모양은 린터가 인정하는 그대로 둔다(CLAUDE.md 「RLS」).
drop policy if exists org_invites_select on public.org_invites;
create policy org_invites_select on public.org_invites for select
  using (
    public.is_org_member(org_id)
    or invitee_id = (select auth.uid())
    or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );

-- 가입할 때 고른 아이디를 같이 받는다(raw_user_meta_data.handle).
-- **아이디 때문에 가입이 실패하면 안 된다.** 형식이 틀리거나 그새 누가 가져갔으면 비워 두고,
-- 앱이 로그인 뒤 「아이디 정하기」를 다시 띄운다.
create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_handle text := lower(trim(both from coalesce(new.raw_user_meta_data ->> 'handle', '')));
begin
  v_handle := ltrim(v_handle, '@');
  if v_handle !~ '^[a-z0-9][a-z0-9_.]{2,19}$' then
    v_handle := null;
  end if;

  begin
    insert into public.profiles (id, email, display_name, locale, handle)
    values (
      new.id,
      new.email,
      coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
      case when new.raw_user_meta_data ->> 'locale' in ('ko', 'en', 'ja', 'zh')
        then new.raw_user_meta_data ->> 'locale'
        else 'ko'
      end,
      v_handle
    )
    on conflict (id) do nothing;
  exception when unique_violation then
    -- 아이디가 이미 쓰이고 있다 — 아이디 없이 만든다
    insert into public.profiles (id, email, display_name, locale)
    values (
      new.id,
      new.email,
      coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
      case when new.raw_user_meta_data ->> 'locale' in ('ko', 'en', 'ja', 'zh')
        then new.raw_user_meta_data ->> 'locale'
        else 'ko'
      end
    )
    on conflict (id) do nothing;
  end;
  return new;
end;
$function$;
