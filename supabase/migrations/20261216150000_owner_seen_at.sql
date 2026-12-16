-- 남이 끝낸 내 할 일 — 주인이 확인할 때까지 컬럼 맨 위에 남긴다
--
-- 남이 내 할 일을 대신 처리하면 지금까지는 푸시 한 번이 전부였다. 그걸 놓치고 다시 들어오면
-- 그 카드는 완료 구역 어딘가에 묻혀 있어서 "해결된 줄도 모르는" 상태가 된다.
-- 그래서 주인이 한 번 확인할 때까지 그 카드를 주인 컬럼 맨 위에 고정한다.
--
-- "확인 대기" = status = 'done' and handled_by <> owner_id and owner_seen_at is null.
-- 누가 처리했는지는 이미 handled_by가 갖고 있어서 컬럼은 "확인한 시각" 하나만 더한다.
--
-- **iOS 1.0과의 호환**: null 허용 컬럼이라 1.0은 모르고 지나간다. 1.0이 완료를 되돌리거나
-- 다시 끝내도 아래 트리거가 owner_seen_at을 정리하므로 서버 액션이 이 컬럼을 몰라도 맞다.
alter table public.todos add column if not exists owner_seen_at timestamptz;

-- 완료가 아니게 되거나 새로 완료되면 확인 기록을 지운다. 액션마다 챙기면 한 곳은 빠뜨린다 —
-- setTodoStatus · handle_for_member · restore · iOS 1.0 경로가 전부 여기를 지난다.
create or replace function public.todos_reset_owner_seen()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status is distinct from 'done'
     or (old.status is distinct from 'done' and new.status = 'done') then
    new.owner_seen_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists todos_reset_owner_seen on public.todos;
create trigger todos_reset_owner_seen
  before update of status on public.todos
  for each row execute function public.todos_reset_owner_seen();

-- 이미 남이 끝내 둔 일은 확인한 것으로 친다 — 배포하는 순간 옛 카드가 한꺼번에 위로 올라오지 않게.
-- updated_at은 건드리지 않는다: 검색이 "최근에 바뀐 순"이라 옛 카드가 검색 맨 위로 올라온다.
alter table public.todos disable trigger todos_touch_updated_at;
update public.todos
set owner_seen_at = coalesce(completed_at, now())
where status = 'done'
  and handled_by is not null
  and handled_by <> owner_id
  and owner_seen_at is null;
alter table public.todos enable trigger todos_touch_updated_at;

-- 보드 조회: 확인 대기인 완료는 "주인별 최근 20개" 밖이어도 늘 싣는다.
-- 안 그러면 오래 안 들어온 사람에게 정작 보여 줘야 할 카드가 잘려 나간다.
create or replace function public.fetch_org_board(
  p_org uuid,
  p_actor uuid,
  p_done_limit int default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not exists (
    select 1 from public.org_members
    where org_id = p_org and user_id = p_actor
  ) then
    raise exception 'NOT_A_MEMBER';
  end if;

  with ranked as (
    select
      t.*,
      case when t.status = 'done' then
        row_number() over (
          partition by t.owner_id
          order by t.completed_at desc nulls last, t.updated_at desc
        )
      end as done_rank
    from public.todos t
    where t.org_id = p_org and t.deleted_at is null
  ),
  kept as (
    select * from ranked
    where status <> 'done'
       or done_rank <= p_done_limit
       or (handled_by is not null and handled_by <> owner_id and owner_seen_at is null)
  )
  select jsonb_build_object(
    'todos', coalesce((
      select jsonb_agg(to_jsonb(k) - 'done_rank' order by k.position, k.created_at)
      from kept k
    ), '[]'::jsonb),

    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id,
        'todo_id', n.todo_id,
        'author_id', n.author_id,
        'content', n.content,
        'created_at', n.created_at,
        'author_name', p.display_name,
        'author_color', p.avatar_color,
        'author_avatar_url', p.avatar_url
      ) order by n.created_at)
      from public.todo_notes n
      join kept k on k.id = n.todo_id
      join public.profiles p on p.id = n.author_id
    ), '[]'::jsonb),

    'participants', coalesce((
      select jsonb_agg(jsonb_build_object('todo_id', tp.todo_id, 'user_id', tp.user_id))
      from public.todo_participants tp
      join kept k on k.id = tp.todo_id
    ), '[]'::jsonb),

    'done_totals', coalesce((
      select jsonb_object_agg(owner_id, n)
      from (
        select owner_id, count(*)::int as n
        from ranked
        where status = 'done'
        group by owner_id
      ) s
    ), '{}'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.fetch_org_board(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.fetch_org_board(uuid, uuid, int) to service_role;
