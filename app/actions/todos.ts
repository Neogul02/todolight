'use server';

import { z } from 'zod';
import { after } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { notify, orgMemberIds } from '@/lib/push';
import { requireAuth, wrap } from './_base';
import { assertMembers, requireMembership } from '@/lib/guards';
import { type ActionT, getActionT } from '@/lib/server-i18n';
import { type FrequentTodo, FREQUENT_WINDOW_DAYS, groupFrequentTodos } from '@/lib/frequent-todos';
import type { ApiResponse } from '@/types/api';
import type { MemberRole, Todo, TodoNote, TodoStatus } from '@/types/db';
import { isAwaitingOwner } from '@/lib/todo-ack';

const titleSchema = (t: ActionT) => z.string().trim().min(1, t('todoTitleRequired')).max(500);
const noteSchema = (t: ActionT) => z.string().trim().min(1, t('noteRequired')).max(1000);
const statusSchema = z.enum(['todo', 'doing', 'done']);
/** 클라이언트가 정한 행 id — 아무 문자열이나 PK로 들어가지 않게 형식만 본다 */
const idSchema = (t: ActionT) => z.string().uuid(t('invalidId'));
const dueSchema = (t: ActionT) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, t('invalidDateFormat'))
    .nullable()
    .optional();

const TODO_COLUMNS =
  'id, org_id, owner_id, title, status, due_date, position, created_by, given_by, handled_by, owner_seen_at, completed_at, created_at, updated_at, deleted_at';

/**
 * 한 사람의 컬럼에 실어 보낼 **완료한 할 일**의 최대 개수.
 *
 * 보드는 완료를 3개만 펼치고 나머지는 접는다(`MemberColumn`의 `VISIBLE_DONE`).
 * 펼쳐 봤을 때 "최근에 뭘 끝냈나"를 훑기에 20이면 넉넉하고, 그 위로는 개수만 있으면 된다.
 * **줄일 때 주의**: 3(VISIBLE_DONE)보다 작아지면 접기 버튼이 의미를 잃는다.
 */
const BOARD_DONE_LIMIT = 20;

/** `fetch_org_board`가 돌려주는 jsonb의 모양 */
type BoardPayload = {
  todos: Todo[];
  notes: TodoNote[];
  participants: { todo_id: string; user_id: string }[];
  /** 주인 id → 그 사람이 완료한 할 일의 **총** 개수(위 상한과 무관한 전체) */
  done_totals: Record<string, number>;
};

/**
 * todo id로 조직을 되짚어 멤버 여부를 확인하고 해당 todo를 돌려준다.
 * role도 함께 돌려준다 — 삭제/복구 경로(assertCanRemove)가 이미 여기서 읽은 role을
 * 재사용하면 같은 조직-유저 쌍을 다시 조회하지 않아도 된다.
 */
async function loadTodoForMember(
  todoId: string,
  userId: string
): Promise<{ todo: Todo; role: MemberRole }> {
  const t = await getActionT();
  const { data, error } = await getSupabaseAdmin()
    .from('todos')
    .select(TODO_COLUMNS)
    .eq('id', todoId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(t('todoNotFound'));
  const todo = data as Todo;
  const role = await requireMembership(todo.org_id, userId);
  return { todo, role };
}

/** 조직 전체의 할 일 + 메모를 한 번에 — 보드가 이걸로 모든 컬럼을 그린다 */
/**
 * 보드가 한 번에 필요한 모든 것 — 할 일 · 메모 · 참여자 · 주인별 완료 총 개수.
 *
 * **왕복 한 번이고 결과가 유계다.**
 *
 * 예전에는 네 가지(멤버 검사 · 할 일 · 메모 · 참여자)를 Promise.all로 함께 보냈다. 그건
 * 순차 왕복 네 번보다 훨씬 나았지만 두 가지가 남아 있었다 — 요청이 여전히 네 개고,
 * **조직의 모든 미삭제 할 일과 모든 메모를 통째로** 읽었다. 완료한 할 일은 영원히 쌓이기만
 * 하므로 이 조회는 무한히 커진다. 실제 데이터로 재 보니 살아 있는 127건 중 미완료는
 * 18건이었다 — 나머지 109건이 매번 실려 오지만 화면에는 사람당 3개만 펼쳐진다.
 *
 * 지금은 `fetch_org_board`가 한 번에 답한다:
 * - **미완료는 전부.** "지금 해야 할 일"이라 사람이 감당할 만큼만 쌓여 자연히 유계이고,
 *   컬럼 정렬(지난 마감 → 오늘 → 나중 → 마감 없음)이 전체를 봐야 성립한다.
 * - **완료는 주인별 최근 20개만.** 그보다 오래된 것은 `doneTotals`의 개수로만 온다 —
 *   보드는 원래 완료를 3개만 펼치고 나머지를 "+N개 더 보기"로 접고 있었다.
 * - 메모·참여자는 **돌려주는 할 일의 것만.**
 * - 멤버 검사는 함수 안에서 하고, 통과 못 하면 아무것도 만들지 않고 바로 예외다.
 *
 * 대가는 하나: 달력에서 **아주 오래전에 끝낸 할 일**은 그 날짜를 눌러도 안 나온다.
 * 미완료는 전부 있으므로 월 격자의 "남은 개수"와 미완료 목록은 그대로다.
 */
export async function fetchOrgTodos(
  orgId: string
): Promise<ApiResponse<{ todos: Todo[]; doneTotals: Record<string, number> }>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();

    const { data, error } = await getSupabaseAdmin()
      .rpc('fetch_org_board', {
        p_org: orgId,
        p_actor: user.id,
        p_done_limit: BOARD_DONE_LIMIT,
      })
      .single<BoardPayload>();
    if (error) {
      // 함수가 던지는 유일한 코드. 그대로 두면 raw 예외 문구가 토스트에 뜬다.
      if (error.message.includes('NOT_A_MEMBER')) throw new Error(t('notAMember'));
      throw new Error(error.message);
    }

    const byTodo = new Map<string, TodoNote[]>();
    data.notes.forEach(n => {
      const list = byTodo.get(n.todo_id) ?? [];
      list.push(n);
      byTodo.set(n.todo_id, list);
    });

    const participantsByTodo = new Map<string, string[]>();
    data.participants.forEach(p => {
      const list = participantsByTodo.get(p.todo_id) ?? [];
      list.push(p.user_id);
      participantsByTodo.set(p.todo_id, list);
    });

    return {
      todos: data.todos.map(t => ({
        ...t,
        notes: byTodo.get(t.id) ?? [],
        participant_ids: participantsByTodo.get(t.id) ?? [],
      })),
      doneTotals: data.done_totals,
    };
  });
}

/**
 * 할 일 추가.
 * ownerId를 넘기면 남의 컬럼에도 꽂아 넣을 수 있다 — "이거 좀 해줘" 케이스.
 */
export async function createTodo(input: {
  orgId: string;
  title: string;
  ownerId?: string;
  dueDate?: string | null;
  /**
   * 클라이언트가 미리 정한 행 id. 낙관적으로 그린 카드와 **같은 id**로 저장해야
   * 뒤이어 도착하는 실시간 INSERT가 같은 행으로 인식돼 카드가 둘로 늘지 않는다.
   * 넘기지 않으면 DB의 기본값(gen_random_uuid)이 쓰인다.
   */
  id?: string;
}): Promise<ApiResponse<Todo>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();

    const title = titleSchema(t).parse(input.title);
    const dueDate = dueSchema(t).parse(input.dueDate ?? null) ?? null;
    const ownerId = input.ownerId ?? user.id;
    const id = input.id ? idSchema(t).parse(input.id) : undefined;

    // 남의 목록에 꽂는 경우 주인도 같은 조직인지 함께 본다(멤버 조회 한 번으로)
    await assertMembers(input.orgId, ownerId === user.id ? [user.id] : [user.id, ownerId]);

    /*
      **position 계산과 삽입을 한 문장으로 한다.**

      예전에는 "그 컬럼의 맨 위 position을 읽고 → 그보다 작은 값으로 insert"를 왕복 두 번에
      나눠 했다. 그 사이에 다른 사람이 같은 컬럼에 넣으면 둘이 같은 값을 읽어 **같은
      position으로 저장된다.** 지금 눈에 띄는 사고는 아니지만(정렬 동점은 created_at으로
      갈린다), position이 double인 이유가 "사이에 끼워 넣기"라서 값이 겹치기 시작하면
      앞으로 만들 드래그 정렬이 그 위에서 바로 무너진다.

      `insert_todo_at_top`은 컬럼(조직 × 주인) 단위 advisory lock 안에서 min을 읽고 넣는다 —
      같은 컬럼에 들어오는 삽입만 줄을 서고 다른 컬럼은 서로 기다리지 않는다.
      왕복도 2회에서 1회로 준다.
    */
    const { data, error } = await getSupabaseAdmin()
      .rpc('insert_todo_at_top', {
        p_id: id ?? null,
        p_org: input.orgId,
        p_owner: ownerId,
        p_title: title,
        p_due: dueDate,
        p_created_by: user.id,
      })
      .single<Todo>();
    if (error) throw new Error(error.message);

    const created = data as Todo;
    const params = { title, due: dueDate };
    after(async () =>
      ownerId !== user.id
        ? notify({
            kind: 'requested',
            to: [ownerId],
            actorId: user.id,
            orgId: input.orgId,
            params,
            refId: created.id,
            data: { todoId: created.id },
          })
        : notify({
            kind: 'teamTodo',
            to: await orgMemberIds(input.orgId),
            actorId: user.id,
            orgId: input.orgId,
            params,
            refId: created.id,
            data: { todoId: created.id },
          })
    );

    return { ...created, notes: [] };
  });
}

/** 상태 변경 — 남의 할 일을 대신 완료 처리하면 handled_by에 내가 남는다 */
export async function setTodoStatus(
  todoId: string,
  status: TodoStatus
): Promise<ApiResponse<Todo>> {
  return wrap(async () => {
    const user = await requireAuth();
    const { todo } = await loadTodoForMember(todoId, user.id);
    const next = statusSchema.parse(status);

    /*
      남의 할 일을 끝내는 건 "대신 처리"다 — 메모가 필수인 길(`handleForMember`)로만 간다.
      예전엔 화면만 막고 있어서 API로는 메모 없이 남의 할 일을 끝낼 수 있었다.
      되돌리기(완료 → 미완료)는 막지 않는다: 잘못 끝낸 걸 누구든 바로잡을 수 있어야 한다.
    */
    if (next === 'done' && todo.status !== 'done' && todo.owner_id !== user.id) {
      const t = await getActionT();
      throw new Error(t('handoffNoteRequired'));
    }

    const patch: Record<string, unknown> = { status: next };
    if (next === 'done') {
      patch.completed_at = new Date().toISOString();
      patch.handled_by = user.id;
    } else {
      patch.completed_at = null;
      patch.handled_by = null;
    }

    const { data, error } = await getSupabaseAdmin()
      .from('todos')
      .update(patch)
      .eq('id', todo.id)
      .select(TODO_COLUMNS)
      .single();
    if (error) throw new Error(error.message);

    // 부탁받은 일을 끝냈으면 부탁한 사람에게(넘겨받은 일이면 넘긴 사람에게)
    const asker = todo.given_by ?? todo.created_by;
    if (next === 'done' && todo.status !== 'done' && asker && asker !== todo.owner_id) {
      after(() =>
        notify({
          kind: 'requestDone',
          to: [asker],
          actorId: user.id,
          orgId: todo.org_id,
          params: { title: todo.title },
          refId: todo.id,
          data: { todoId: todo.id },
        })
      );
    }
    return data as Todo;
  });
}

/** 제목 · 마감일 · 담당자 수정 */
export async function updateTodo(
  todoId: string,
  patch: { title?: string; dueDate?: string | null; ownerId?: string }
): Promise<ApiResponse<Todo>> {
  return wrap(async () => {
    const user = await requireAuth();
    const { todo, role } = await loadTodoForMember(todoId, user.id);
    const t = await getActionT();

    /*
      제목·마감은 주인 · 만든 사람 · 방장/관리자만 고친다 — 카드의 「수정」이 그 사람들에게만
      보이는 것과 같은 규칙. 예전엔 화면만 숨기고 서버는 멤버면 누구나 받아 줬다.
      role은 loadTodoForMember가 이미 읽은 값이라 조회가 늘지 않는다.
    */
    if (
      (patch.title !== undefined || patch.dueDate !== undefined) &&
      !canManageTodo(todo, user.id, role)
    ) {
      throw new Error(t('cannotEditTodo'));
    }

    const update: Record<string, unknown> = {};
    if (patch.title !== undefined) update.title = titleSchema(t).parse(patch.title);
    if (patch.dueDate !== undefined) update.due_date = dueSchema(t).parse(patch.dueDate) ?? null;
    const reassign = patch.ownerId !== undefined && patch.ownerId !== todo.owner_id;
    if (Object.keys(update).length === 0 && !reassign) return todo;

    let result = todo;
    if (Object.keys(update).length > 0) {
      const { data, error } = await getSupabaseAdmin()
        .from('todos')
        .update(update)
        .eq('id', todo.id)
        .select(TODO_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      result = data as Todo;
    }
    /*
      주인 바꾸기는 넘기기와 같은 길로 보낸다. 예전에는 여기서 owner_id만 바꿔서
      **조직 멤버면 누구나** 남의 할 일을 다른 컬럼으로 치울 수 있었고, 받는 사람이
      같이하기 참여자면 컬럼에 두 번 뜨는 것도 그대로였다.
    */
    if (reassign) result = (await giveTodoAs(user.id, todo.id, patch.ownerId!, null, t)).todo;

    if (Object.keys(update).length > 0) {
      const params = {
        title: result.title,
        due: patch.dueDate !== undefined ? result.due_date : null,
      };
      after(async () =>
        todo.owner_id !== user.id
          ? notify({
              kind: 'edited',
              to: [todo.owner_id],
              actorId: user.id,
              orgId: todo.org_id,
              params,
              refId: todo.id,
              data: { todoId: todo.id },
            })
          : notify({
              kind: 'teamTodoEdited',
              to: await orgMemberIds(todo.org_id),
              actorId: user.id,
              orgId: todo.org_id,
              params,
              refId: todo.id,
              data: { todoId: todo.id },
            })
      );
    }
    if (reassign) {
      after(() =>
        notify({
          kind: 'given',
          to: [patch.ownerId!],
          actorId: user.id,
          orgId: todo.org_id,
          params: { title: result.title },
          refId: todo.id,
          data: { todoId: todo.id },
        })
      );
    }
    return result;
  });
}

/** `give_todo`가 던지는 코드를 해요체 문구로 옮긴다 */
function giveRpcError(message: string, t: ActionT): Error {
  if (message.includes('TODO_NOT_FOUND')) return new Error(t('todoNotFound'));
  if (message.includes('TARGET_NOT_MEMBER')) return new Error(t('giveTargetNotMember'));
  if (message.includes('NOT_A_MEMBER')) return new Error(t('notAMember'));
  if (message.includes('CANNOT_GIVE')) return new Error(t('cannotGiveTodo'));
  if (message.includes('ALREADY_DONE')) return new Error(t('cannotGiveDone'));
  if (message.includes('SAME_OWNER')) return new Error(t('giveSameOwner'));
  return new Error(message);
}

/** 넘기기 본체 — 검사·이동·참여 정리·메모가 `give_todo` 한 트랜잭션이다 */
async function giveTodoAs(
  actorId: string,
  todoId: string,
  toUserId: string,
  note: string | null,
  t: ActionT
): Promise<{ todo: Todo; note: TodoNote | null }> {
  const { data, error } = await getSupabaseAdmin()
    .rpc('give_todo', { p_todo: todoId, p_actor: actorId, p_to: toUserId, p_note: note })
    .single<{ todo: Todo; note: TodoNote | null }>();
  if (error) throw giveRpcError(error.message, t);
  return data;
}

/**
 * 넘기기 — 내 할 일을 다른 팀원 컬럼으로 옮긴다("이거 네가 좀 맡아 줘").
 *
 * 할 수 있는 사람은 지우기와 같다: 주인 · 만든 사람 · 방장/관리자. 받는 사람 카드에는
 * "OOO이 넘김" 배지가 뜬다(`given_by`) — 부탁 배지와 같은 이유로, 왜 내 목록에 있는지를
 * 카드에서 바로 알아야 한다. 메모는 선택이다 — 대신 처리와 달리 일이 끝난 게 아니라
 * 옮겨 간 것뿐이라 카드 자체가 맥락을 들고 간다.
 */
export async function giveTodo(
  todoId: string,
  toUserId: string,
  note?: string | null
): Promise<ApiResponse<{ todo: Todo; note: TodoNote | null }>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const id = idSchema(t).parse(todoId);
    const to = idSchema(t).parse(toUserId);
    const trimmed = note?.trim() ? noteSchema(t).parse(note) : null;

    const result = await giveTodoAs(user.id, id, to, trimmed, t);
    const given = result.todo;
    after(() =>
      notify({
        kind: 'given',
        to: [to],
        actorId: user.id,
        orgId: given.org_id,
        params: { title: given.title, note: trimmed },
        refId: given.id,
        data: { todoId: given.id },
      })
    );

    return result;
  });
}

/**
 * 순서 바꾸기 — 꾹 눌러 드래그로 옮긴 뒤 새 위치(double)만 반영한다.
 * 어느 항목 사이에 끼워 넣을지는 클라이언트가 이미 계산해서 보낸다(두 이웃 position의 평균 등) —
 * 서버는 그 값을 그대로 저장할 뿐, 같은 마감일 그룹인지 같은 건 여기서 다시 검증하지 않는다
 * (position은 순전히 표시 순서일 뿐이라 잘못된 값이 들어와도 다른 사람 데이터를 해치지 않는다).
 */
export async function reorderTodo(todoId: string, position: number): Promise<ApiResponse<Todo>> {
  return wrap(async () => {
    const user = await requireAuth();
    const { todo } = await loadTodoForMember(todoId, user.id);
    const t = await getActionT();
    const parsed = z.number().finite(t('invalidPosition')).parse(position);

    const { data, error } = await getSupabaseAdmin()
      .from('todos')
      .update({ position: parsed })
      .eq('id', todo.id)
      .select(TODO_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return data as Todo;
  });
}

/**
 * 할 일을 "관리"할 수 있는 사람 — 고치기 · 지우기 · 되살리기 · 넘기기가 전부 이 규칙이다:
 * 할 일의 주인 · 그 할 일을 만든 사람 · 방장/관리자. (`give_todo`도 SQL로 같은 규칙을 갖는다)
 */
function canManageTodo(todo: Todo, userId: string, role: MemberRole): boolean {
  return (
    todo.owner_id === userId || todo.created_by === userId || role === 'owner' || role === 'admin'
  );
}

async function assertCanRemove(todo: Todo, userId: string, role: MemberRole): Promise<void> {
  if (!canManageTodo(todo, userId, role)) {
    const t = await getActionT();
    throw new Error(t('cannotDeleteTodo'));
  }
}

/**
 * 삭제 — 실제로 지우지 않고 deleted_at만 찍는다(소프트 삭제).
 * 카드 오른쪽 X는 확인 절차 없이 바로 눌리므로, 잘못 눌러도 되살릴 수 있어야 한다.
 */
export async function deleteTodo(todoId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const { todo, role } = await loadTodoForMember(todoId, user.id);
    await assertCanRemove(todo, user.id, role);

    const { error } = await getSupabaseAdmin()
      .from('todos')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', todo.id);
    if (error) throw new Error(error.message);
    after(() =>
      notify({
        kind: 'deleted',
        to: [todo.owner_id],
        actorId: user.id,
        orgId: todo.org_id,
        params: { title: todo.title },
        refId: todo.id,
      })
    );
    return null;
  });
}

/**
 * 삭제 취소. 지운 직후 토스트의 "실행취소"가 부른다.
 * 이미 지워진 행을 다뤄야 해서 loadTodoForMember(살아 있는 행만 조회)를 쓸 수 없다.
 */
export async function restoreTodo(todoId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();

    const { data, error } = await getSupabaseAdmin()
      .from('todos')
      .select(TODO_COLUMNS)
      .eq('id', todoId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(t('todoNotFound'));

    const todo = data as Todo;
    const role = await requireMembership(todo.org_id, user.id);
    await assertCanRemove(todo, user.id, role);

    const { error: restoreError } = await getSupabaseAdmin()
      .from('todos')
      .update({ deleted_at: null })
      .eq('id', todo.id);
    if (restoreError) throw new Error(restoreError.message);
    return null;
  });
}

/**
 * 남이 대신 끝낸 내 할 일을 **확인했다고** 표시한다 — 컬럼 맨 위 고정이 풀리고 완료 구역으로 내려간다.
 *
 * 주인만 할 수 있다. "주인이 봤다"를 남이 대신 찍으면 고정하는 의미가 없다.
 * 이미 확인했거나 확인할 거리가 아니면 아무것도 바꾸지 않고 지금 행을 돌려준다 —
 * 두 기기에서 거의 동시에 눌러도 오류 토스트가 뜨지 않게.
 */
export async function acknowledgeHandled(todoId: string): Promise<ApiResponse<Todo>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const id = idSchema(t).parse(todoId);
    const { todo } = await loadTodoForMember(id, user.id);
    if (todo.owner_id !== user.id) throw new Error(t('onlyOwnerCanAcknowledge'));
    if (!isAwaitingOwner(todo)) return todo;

    const { data, error } = await getSupabaseAdmin()
      .from('todos')
      .update({ owner_seen_at: new Date().toISOString() })
      .eq('id', todo.id)
      .is('owner_seen_at', null)
      .select(TODO_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Todo | null) ?? todo;
  });
}

/** 메모 추가 — "내가 대신 처리했음" 같은 한 줄을 남기는 용도 */
export async function addTodoNote(todoId: string, content: string): Promise<ApiResponse<TodoNote>> {
  return wrap(async () => {
    const user = await requireAuth();
    const { todo } = await loadTodoForMember(todoId, user.id);
    const t = await getActionT();
    const parsed = noteSchema(t).parse(content);

    // insert와 프로필 조회는 서로의 결과를 기다릴 이유가 없다 — 둘 다 todo.id/user.id만 있으면 된다.
    const [{ data, error }, { data: profile }] = await Promise.all([
      getSupabaseAdmin()
        .from('todo_notes')
        .insert({ todo_id: todo.id, author_id: user.id, content: parsed })
        .select('id, todo_id, author_id, content, created_at')
        .single(),
      getSupabaseAdmin()
        .from('profiles')
        .select('display_name, avatar_color, avatar_url')
        .eq('id', user.id)
        .maybeSingle(),
    ]);
    if (error) throw new Error(error.message);
    after(() =>
      notify({
        kind: 'noted',
        to: [todo.owner_id],
        actorId: user.id,
        orgId: todo.org_id,
        params: { title: todo.title, note: parsed },
        refId: todo.id,
        data: { todoId: todo.id },
      })
    );

    return {
      ...(data as TodoNote),
      author_name: profile?.display_name,
      author_color: profile?.avatar_color ?? null,
      author_avatar_url: profile?.avatar_url ?? null,
    };
  });
}

/** 메모 수정 — 작성자 본인만. 작성자·아바타는 안 바뀌므로 낙관적 반영이 가능하다 */
export async function updateTodoNote(
  noteId: string,
  content: string
): Promise<ApiResponse<TodoNote>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const parsed = noteSchema(t).parse(content);

    const { data: note } = await getSupabaseAdmin()
      .from('todo_notes')
      .select('id, author_id')
      .eq('id', noteId)
      .maybeSingle();
    if (!note) throw new Error(t('noteNotFound'));
    if (note.author_id !== user.id) throw new Error(t('cannotEditNote'));

    const { data, error } = await getSupabaseAdmin()
      .from('todo_notes')
      .update({ content: parsed })
      .eq('id', noteId)
      .select('id, todo_id, author_id, content, created_at')
      .single();
    if (error) throw new Error(error.message);
    return data as TodoNote;
  });
}

/**
 * 대신 처리 — 완료 표시 + 메모를 한 번에 (남의 할 일 체크박스).
 *
 * `handle_for_member` 한 트랜잭션이다. 예전엔 완료 표시와 메모 insert를 별개 요청으로 동시에
 * 보내서, 하나만 성공하면 **메모 없이 완료된** 할 일이 남았다. 이미 끝난 할 일이면 막는다 —
 * 둘이 거의 동시에 누르면 나중 사람이 handled_by를 덮어썼다. 왕복도 3→1이다.
 */
export async function handleForMember(
  todoId: string,
  note: string
): Promise<ApiResponse<{ todo: Todo; note: TodoNote }>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const id = idSchema(t).parse(todoId);
    const parsedNote = noteSchema(t).parse(note);

    const { data, error } = await getSupabaseAdmin()
      .rpc('handle_for_member', { p_todo: id, p_actor: user.id, p_note: parsedNote })
      .single<{ todo: Todo; note: TodoNote }>();
    if (error) {
      if (error.message.includes('TODO_NOT_FOUND')) throw new Error(t('todoNotFound'));
      if (error.message.includes('NOT_A_MEMBER')) throw new Error(t('notAMember'));
      if (error.message.includes('ALREADY_DONE')) throw new Error(t('alreadyDone'));
      throw new Error(error.message);
    }
    const todo = data.todo;
    after(() =>
      notify({
        kind: 'handled',
        to: [todo.owner_id],
        actorId: user.id,
        orgId: todo.org_id,
        params: { title: todo.title, note: parsedNote },
        refId: todo.id,
        data: { todoId: todo.id },
      })
    );

    return data;
  });
}

export async function deleteTodoNote(noteId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const { data: note } = await getSupabaseAdmin()
      .from('todo_notes')
      .select('id, author_id')
      .eq('id', noteId)
      .maybeSingle();
    if (!note) throw new Error(t('noteNotFound'));
    if (note.author_id !== user.id) throw new Error(t('cannotDeleteNote'));

    const { error } = await getSupabaseAdmin().from('todo_notes').delete().eq('id', noteId);
    if (error) throw new Error(error.message);
    return null;
  });
}

/** 검색 결과 한 번에 돌려주는 최대 개수 — 더 넓히려면 검색어를 좁히는 게 맞다 */
const SEARCH_LIMIT = 50;

/** 검색 결과 한 줄. `notes`에는 그 할 일의 메모가 전부(작성자 이름 없이) 실린다 */
export type TodoSearchHit = Todo & {
  /** 제목이 아니라 메모에서 걸렸으면 그 메모(가장 최근 것 하나) */
  matched_note: Pick<TodoNote, 'id' | 'author_id' | 'content' | 'created_at'> | null;
};

/**
 * `ilike` 패턴의 와일드카드를 글자 그대로 찾게 바꾼다.
 * 안 바꾸면 "100%"를 찾았는데 "100"으로 시작하는 모든 것이 걸린다.
 */
function escapeLike(raw: string): string {
  return raw.replace(/[\\%_]/g, c => `\\${c}`);
}

/**
 * 조직의 할 일 검색 — **완료한 것까지** 제목과 메모에서 찾는다.
 *
 * 보드 조회(`fetchOrgTodos`)는 완료를 주인별 최근 20개만 받아 오므로 클라이언트 캐시를
 * 거르는 걸로는 "예전에 누가 했던 일"을 못 찾는다. 그래서 서버에서 직접 찾는다.
 *
 * - `.or()`에 검색어를 넣지 않는다 — PostgREST 필터 문법(쉼표·괄호)이 사용자 입력과
 *   섞이면 쿼리가 깨진다. 제목과 메모를 **따로** 찾아 합친다.
 * - 메모 검색은 `todos!inner`로 조직·삭제 여부를 같이 거른다(메모에는 org_id가 없다).
 * - `ownerId`로 사람을 좁힐 수 있고, 그때는 검색어 없이도 그 사람의 최근 할 일을 준다
 *   ("내가 예전에 뭐 했지"를 훑는 경로).
 * - 최근에 바뀐 순(`updated_at desc`) — `todos_org_updated_idx`가 그대로 받는다.
 */
export async function searchTodos(input: {
  orgId: string;
  query?: string;
  ownerId?: string | null;
}): Promise<ApiResponse<TodoSearchHit[]>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const parsed = z
      .object({
        orgId: idSchema(t),
        query: z.string().trim().max(100).optional(),
        ownerId: idSchema(t).nullable().optional(),
      })
      .parse(input);
    const query = parsed.query ?? '';
    const ownerId = parsed.ownerId ?? null;

    await requireMembership(parsed.orgId, user.id);
    // 검색어도 사람도 없으면 "전부"라는 뜻인데, 그건 보드가 이미 보여 준다
    if (!query && !ownerId) return [];

    const db = getSupabaseAdmin();
    const pattern = `%${escapeLike(query)}%`;

    let titleQ = db
      .from('todos')
      .select(TODO_COLUMNS)
      .eq('org_id', parsed.orgId)
      .is('deleted_at', null);
    if (query) titleQ = titleQ.ilike('title', pattern);
    if (ownerId) titleQ = titleQ.eq('owner_id', ownerId);

    let noteQ = query
      ? db
          .from('todo_notes')
          .select(
            'id, todo_id, author_id, content, created_at, todos!inner(org_id, owner_id, deleted_at)'
          )
          .eq('todos.org_id', parsed.orgId)
          .is('todos.deleted_at', null)
          .ilike('content', pattern)
      : null;
    if (noteQ && ownerId) noteQ = noteQ.eq('todos.owner_id', ownerId);

    const [titleRes, noteRes] = await Promise.all([
      titleQ.order('updated_at', { ascending: false }).limit(SEARCH_LIMIT),
      noteQ
        ? noteQ.order('created_at', { ascending: false }).limit(SEARCH_LIMIT)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (titleRes.error) throw new Error(titleRes.error.message);
    if (noteRes.error) throw new Error(noteRes.error.message);

    const byId = new Map<string, TodoSearchHit>();
    (titleRes.data as Todo[]).forEach(todo => byId.set(todo.id, { ...todo, matched_note: null }));

    // 메모에서 걸린 할 일 — 최근 메모 순이라 할 일마다 처음 만난 메모가 가장 최근 것이다
    const noteByTodo = new Map<string, TodoSearchHit['matched_note']>();
    (
      (noteRes.data ?? []) as unknown as {
        id: string;
        todo_id: string;
        author_id: string;
        content: string;
        created_at: string;
      }[]
    ).forEach(n => {
      if (noteByTodo.has(n.todo_id)) return;
      noteByTodo.set(n.todo_id, {
        id: n.id,
        author_id: n.author_id,
        content: n.content,
        created_at: n.created_at,
      });
    });

    const missing = [...noteByTodo.keys()].filter(id => !byId.has(id));
    if (missing.length > 0) {
      const { data, error } = await db
        .from('todos')
        .select(TODO_COLUMNS)
        .in('id', missing)
        .is('deleted_at', null);
      if (error) throw new Error(error.message);
      (data as Todo[]).forEach(todo => byId.set(todo.id, { ...todo, matched_note: null }));
    }
    // 제목으로도 걸린 할 일에는 메모를 안 붙인다 — 제목이 이미 답이다
    noteByTodo.forEach((note, todoId) => {
      const hit = byId.get(todoId);
      if (hit && !(query && hit.title.toLowerCase().includes(query.toLowerCase()))) {
        hit.matched_note = note;
      }
    });

    const hits = [...byId.values()]
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0))
      .slice(0, SEARCH_LIMIT);
    if (hits.length === 0) return hits;

    /*
      결과를 누르면 메모가 펼쳐진다 — "그때 어떻게 했더라"의 답은 대개 메모에 있다.
      결과가 50개로 묶여 있어 메모도 그만큼만 읽는다. 작성자 이름은 클라이언트가 멤버
      목록으로 붙인다(나간 사람은 "알 수 없음"으로 떨어진다).
    */
    const { data: notes, error: notesError } = await db
      .from('todo_notes')
      .select('id, todo_id, author_id, content, created_at')
      .in(
        'todo_id',
        hits.map(h => h.id)
      )
      .order('created_at', { ascending: true });
    if (notesError) throw new Error(notesError.message);
    const notesByTodo = new Map<string, TodoNote[]>();
    (notes as TodoNote[]).forEach(n => {
      const list = notesByTodo.get(n.todo_id) ?? [];
      list.push(n);
      notesByTodo.set(n.todo_id, list);
    });
    return hits.map(h => ({ ...h, notes: notesByTodo.get(h.id) ?? [] }));
  });
}

/**
 * 사람별 자주 하는 일 — 최근 90일 동안 같은 제목으로 3번 이상 **끝낸** 일.
 *
 * 컬럼 추가 칸에 추천으로 뜬다. 조직 단위로 한 번에 답한다 — 컬럼마다 부르면 멤버 수만큼
 * 요청이 나간다. 묶는 규칙은 `lib/frequent-todos.ts`(비슷한 말은 묶지 않는다).
 * 끝낸 시각 순으로 읽어 오고 상한을 둔다 — 90일 동안 한 조직이 끝내는 일은 많아야 몇백 건이다.
 */
export async function fetchFrequentTodos(
  orgId: string
): Promise<ApiResponse<Record<string, FrequentTodo[]>>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const parsedOrg = idSchema(t).parse(orgId);
    await requireMembership(parsedOrg, user.id);

    const since = new Date(Date.now() - FREQUENT_WINDOW_DAYS * 86_400_000).toISOString();
    const { data, error } = await getSupabaseAdmin()
      .from('todos')
      .select('owner_id, title')
      .eq('org_id', parsedOrg)
      .eq('status', 'done')
      .is('deleted_at', null)
      .gte('completed_at', since)
      .order('completed_at', { ascending: false })
      .limit(2000);
    if (error) throw new Error(error.message);
    return groupFrequentTodos(data ?? []);
  });
}
