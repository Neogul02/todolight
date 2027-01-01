'use client';

import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  addTodoNote,
  createTodo,
  deleteTodo,
  deleteTodoNote,
  giveTodo,
  acknowledgeHandled,
  handleForMember,
  reorderTodo,
  restoreTodo,
  setTodoStatus,
  updateTodo,
  updateTodoNote,
} from '@/app/actions/todos';
import { joinTodo, leaveTodo } from '@/app/actions/todo-participants';
import { useApp } from '@/app/(app)/OrgContext';
import { dropFromOutbox, keepInOutbox, type OutboxWrite } from '@/lib/outbox';
import { clearTodoPending, markTodoPending } from '@/lib/pending-todos';
import { showMsg, showUndo } from '@/lib/toast';
import { boardKeys } from './useOrgBoard';
import { pulseGlow } from '@/lib/glow';
import type { MemberSummary, Todo, TodoNote, TodoStatus } from '@/types/db';

/**
 * 뮤테이션이 끝난 뒤 서버 상태로 맞추는 재조회를 이만큼 미뤄 모은다.
 *
 * 체크를 다섯 번 연달아 누르면 예전엔 `fetchOrgTodos`가 다섯 번 돌았다 — 화면은 이미
 * 낙관적으로 맞아 있는데 왕복만 다섯 번 나가고, 그때마다 다음 낙관적 패치가 `cancelQueries`로
 * 그 요청들을 취소하느라 churn이 생겼다. 마지막 요청 기준 한 번만 돌리면 결과는 같다.
 *
 * 값이 이 정도인 이유: 연타 간격이 대략 150~400ms라 그보다 넉넉해야 한 묶음으로 모이고,
 * 더 늘리면 남이 바꾼 내용이 늦게 따라온다(실시간 구독이 그 사이를 메우긴 한다).
 */
const RESYNC_COALESCE_MS = 400;

/**
 * 조직별로 예약해 둔 재조회 타이머.
 *
 * `useTodoMutations`는 카드마다(그것도 카드 하나에 두 번) 불려서 인스턴스가 수십 개다 —
 * 훅 안의 ref에 두면 카드마다 따로 모여 여러 장을 연달아 누를 때 하나도 안 합쳐진다.
 * 모듈 수준에 둬야 같은 조직의 모든 카드가 같은 타이머를 나눠 쓴다(lib/pending-todos.ts와 같은 이유).
 */
/** 낙관적으로 그린 메모의 임시 id — 서버 id를 받기 전이라 고치거나 지울 수 없다 */
export function isPendingNote(noteId: string): boolean {
  return noteId.startsWith('pending-');
}

const scheduledResync = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * 보드의 할 일 쓰기 동작을 한곳에 모은다.
 *
 * 체크와 삭제는 낙관적으로 반영한다 — 모바일에서 서버 왕복(200~500ms)을 기다리면
 * 탭이 씹힌 것처럼 느껴진다. 실패하면 직전 캐시로 되돌리고 이유를 알린다.
 */
export function useTodoMutations(orgId: string | null) {
  const queryClient = useQueryClient();
  const t = useTranslations('toast');
  const tCommon = useTranslations('common');
  const { userId } = useApp();
  const key = boardKeys.todos(orgId ?? '');

  /**
   * 오프라인이면 react-query가 멈춰 뒀다 연결될 때 보낸다. 그 사이 창이 닫혀도 남도록 적어 둔다.
   * 추가·체크·고치기·지우기만이다(lib/outbox.ts). 나머지 쓰기는 `networkMode: 'always'`로 바로 실패시킨다 —
   * 멈춰 두면 메모나 넘기기가 몇 시간 뒤 몰래 나간다.
   */
  function keepIfOffline(write: OutboxWrite): string | undefined {
    return onlineManager.isOnline() ? undefined : keepInOutbox(userId, write);
  }

  /**
   * 캐시를 즉시 바꾸고 되돌릴 스냅샷을 반환한다.
   *
   * 진행 중인 refetch를 먼저 취소해야 한다. onSettled마다 invalidate가 돌기 때문에
   * 이전 요청이 아직 날아다니는 상황이 흔한데, 그게 낙관적 패치보다 늦게 도착하면
   * 방금 바꾼 값을 옛날 값으로 덮어써서 체크가 저 혼자 풀리는 것처럼 보인다.
   */
  async function patch(updater: (todos: Todo[]) => Todo[]): Promise<Todo[] | undefined> {
    await queryClient.cancelQueries({ queryKey: key });
    const snapshot = queryClient.getQueryData<Todo[]>(key);
    queryClient.setQueryData<Todo[]>(key, old => (old ? updater(old) : old));
    return snapshot;
  }

  function rollback(snapshot: Todo[] | undefined, error: Error) {
    if (snapshot) queryClient.setQueryData<Todo[]>(key, snapshot);
    showMsg(error.message, 'error');
  }

  const scheduleKey = orgId ?? '';

  function cancelScheduledResync() {
    const timer = scheduledResync.get(scheduleKey);
    if (timer) clearTimeout(timer);
    scheduledResync.delete(scheduleKey);
  }

  /**
   * 서버가 보낸 최종 상태로 **지금** 맞춘다.
   * 낙관적으로 그리지 않는 동작(메모 추가·되살리기)에 쓴다 — 화면이 서버 응답을 기다리고
   * 있는 중이라 여기서 미루면 방금 쓴 메모가 늦게 나타난다.
   */
  function resyncNow() {
    cancelScheduledResync();
    queryClient.invalidateQueries({ queryKey: key });
  }

  /**
   * 서버가 보낸 최종 상태로 **곧** 맞춘다(연달아 부르면 마지막 것 하나만 돈다).
   * 이미 낙관적으로 반영해 둔 동작에 쓴다 — 화면은 벌써 맞아 있으니 왕복을 서두를 이유가 없고,
   * 실시간 이벤트와 순서가 엇갈려도 이 한 번으로 수렴한다.
   */
  function resyncSoon() {
    cancelScheduledResync();
    scheduledResync.set(
      scheduleKey,
      setTimeout(() => {
        scheduledResync.delete(scheduleKey);
        queryClient.invalidateQueries({ queryKey: key });
      }, RESYNC_COALESCE_MS)
    );
  }

  /**
   * 요청이 끝났으니 실시간 병합을 다시 허용하고 서버 상태로 맞춘다.
   *
   * **해제는 미루지 않는다.** 재조회는 모아서 한 번만 돌려도 되지만, 실시간 병합 차단이
   * 늦게 풀리면 그 사이 도착한 남의 변경이 통째로 버려진다.
   */
  function settle(todoId: string) {
    clearTodoPending(todoId);
    resyncSoon();
  }

  const toggleStatus = useMutation({
    mutationFn: async (input: { todo: Todo; next: TodoStatus; actorId: string }) => {
      const res = await setTodoStatus(input.todo.id, input.next);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      const done = input.next === 'done';
      // 끝낸 순간 화면 위쪽 빛이 한 번 밝아진다 — 낙관적 반영과 같은 박자여야 한다
      if (done) pulseGlow();
      markTodoPending(input.todo.id);
      const kept = keepIfOffline({ kind: 'status', id: input.todo.id, status: input.next });
      return {
        kept,
        snapshot: await patch(todos =>
          todos.map(t =>
            t.id === input.todo.id
              ? {
                  ...t,
                  status: input.next,
                  // 서버가 채우는 값과 같은 규칙으로 미리 채워야 "대신 처리" 배지가 깜빡이지 않는다
                  handled_by: done ? input.actorId : null,
                  completed_at: done ? new Date().toISOString() : null,
                  // DB 트리거와 같은 규칙 — 완료가 바뀌면 "주인 확인"도 처음으로
                  owner_seen_at: null,
                }
              : t
          )
        ),
      };
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: (_data, _error, input, context) => {
      dropFromOutbox(context?.kept);
      settle(input.todo.id);
    },
  });

  /**
   * 할 일 추가.
   *
   * 예전에는 컴포넌트가 `createTodo`를 직접 부르고 응답을 기다린 뒤 목록을 통째로
   * 다시 읽었다 — 서버 왕복 두 번(추가 ~350ms + 전체 재조회 ~300ms) 동안 화면이
   * 아무 반응도 하지 않아서 "가끔 렉이 걸린다"로 느껴졌다. 체크·삭제와 같은 규칙으로 맞춘다.
   *
   * id를 **클라이언트가 먼저 정해서** 보낸다. 임시 id로 그렸다가 나중에 바꾸면,
   * 그 사이 도착한 실시간 INSERT가 다른 id로 보여 카드가 둘로 늘어난다.
   * 같은 id로 저장하면 실시간 병합이 그냥 같은 행 갱신이 된다.
   */
  const create = useMutation({
    mutationFn: async (input: {
      todo: Todo;
      orgId: string;
    }) => {
      const res = await createTodo({
        id: input.todo.id,
        orgId: input.orgId,
        title: input.todo.title,
        ownerId: input.todo.owner_id,
        dueDate: input.todo.due_date,
      });
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      pulseGlow();
      markTodoPending(input.todo.id);
      const kept = keepIfOffline({
        kind: 'create',
        id: input.todo.id,
        orgId: input.orgId,
        title: input.todo.title,
        ownerId: input.todo.owner_id,
        dueDate: input.todo.due_date,
      });
      return { kept, snapshot: await patch(todos => [input.todo, ...todos]) };
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: (_data, _error, input, context) => {
      dropFromOutbox(context?.kept);
      settle(input.todo.id);
    },
  });

  const restore = useMutation({
    networkMode: 'always',
    mutationFn: async (todo: Todo) => {
      const res = await restoreTodo(todo.id);
      if (!res.success) throw new Error(res.error);
      return todo;
    },
    // 되살리기는 목록 순서를 서버가 다시 알려줘야 해서 낙관적으로 끼워 넣지 않는다
    onError: (error: Error) => showMsg(error.message, 'error'),
    onSettled: resyncNow,
  });

  const remove = useMutation({
    mutationFn: async (todo: Todo) => {
      const res = await deleteTodo(todo.id);
      if (!res.success) throw new Error(res.error);
      return todo;
    },
    onMutate: async todo => {
      markTodoPending(todo.id);
      const kept = keepIfOffline({ kind: 'delete', id: todo.id });
      return { kept, snapshot: await patch(todos => todos.filter(t => t.id !== todo.id)) };
    },
    onError: (error: Error, _todo, context) => rollback(context?.snapshot, error),
    // 확인 창 없이 지우는 대신 되돌릴 기회를 준다 (소프트 삭제라 행은 남아 있다)
    onSuccess: todo => showUndo(t('todoDeleted'), tCommon('undo'), () => restore.mutate(todo)),
    onSettled: (_data, _error, todo, context) => {
      dropFromOutbox(context?.kept);
      settle(todo.id);
    },
  });

  /**
   * 제목·마감 고치기. **바꾼 칸만 보낸다** — 마감만 바꿨는데 제목까지 실어 보내면, 그 사이
   * 실시간으로 들어온 남의 제목 수정을 내가 들고 있던 옛 제목으로 덮어쓴다.
   */
  const edit = useMutation({
    mutationFn: async (input: { todo: Todo; title?: string; dueDate?: string | null }) => {
      const res = await updateTodo(input.todo.id, { title: input.title, dueDate: input.dueDate });
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      markTodoPending(input.todo.id);
      const kept = keepIfOffline({ kind: 'edit', id: input.todo.id, title: input.title, dueDate: input.dueDate });
      return {
        kept,
        snapshot: await patch(todos =>
          todos.map(t =>
            t.id === input.todo.id
              ? {
                  ...t,
                  ...(input.title !== undefined && { title: input.title }),
                  ...(input.dueDate !== undefined && { due_date: input.dueDate }),
                }
              : t
          )
        ),
      };
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: (_data, _error, input, context) => {
      dropFromOutbox(context?.kept);
      settle(input.todo.id);
    },
  });

  /**
   * 순서 바꾸기 — 꾹 눌러 드래그로 옮긴 뒤 새 position만 반영한다.
   * 컬럼(MemberColumn)이 이웃 두 항목의 position 평균으로 새 값을 미리 계산해서 보낸다 —
   * 화면은 드래그하는 동안 이미 그 순서로 움직이고 있으니 낙관적 반영은 값만 맞추면 된다.
   */
  const reorder = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todoId: string; position: number }) => {
      const res = await reorderTodo(input.todoId, input.position);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      markTodoPending(input.todoId);
      return {
        snapshot: await patch(todos =>
          todos.map(t => (t.id === input.todoId ? { ...t, position: input.position } : t))
        ),
      };
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: (_data, _error, input) => settle(input.todoId),
  });

  /**
   * 넘기기 — 받는 사람 컬럼의 맨 위로 옮긴다.
   *
   * 낙관적으로 옮긴다. 서버(`give_todo`)와 같은 규칙으로 미리 채워야 카드가 받는 컬럼에서
   * 한 번 튀지 않는다 — 주인 · 넘긴 사람 · 맨 위 position · 받는 사람의 같이하기 참여 해제.
   * 지우기처럼 실행취소 토스트를 띄운다(되돌리기 = 원래 주인에게 다시 넘기기, 메모 없이).
   */
  const give = useMutation({
    networkMode: 'always',
    mutationFn: async (input: {
      todo: Todo;
      toUserId: string;
      toName: string;
      actorId: string;
      note?: string;
      /** 실행취소로 되돌리는 중 — 또 실행취소 토스트를 띄우지 않는다 */
      isUndo?: boolean;
    }) => {
      const res = await giveTodo(input.todo.id, input.toUserId, input.note ?? null);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      markTodoPending(input.todo.id);
      return {
        snapshot: await patch(todos => {
          const top = todos
            .filter(t => t.owner_id === input.toUserId && t.id !== input.todo.id)
            .reduce((min, t) => Math.min(min, t.position), 1);
          return todos.map(t =>
            t.id === input.todo.id
              ? {
                  ...t,
                  owner_id: input.toUserId,
                  given_by: input.actorId,
                  position: top - 1,
                  participant_ids: (t.participant_ids ?? []).filter(id => id !== input.toUserId),
                }
              : t
          );
        }),
      };
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSuccess: (_data, input) => {
      if (input.isUndo) return;
      const from = input.todo.owner_id;
      showUndo(t('todoGiven', { name: input.toName }), tCommon('undo'), () =>
        give.mutate({ ...input, todo: { ...input.todo, owner_id: input.toUserId }, toUserId: from, note: undefined, isUndo: true })
      );
    },
    onSettled: (_data, _error, input) => {
      clearTodoPending(input.todo.id);
      // 메모를 함께 남겼으면 작성자 조인이 필요해서 바로 맞춘다
      if (input.note?.trim()) resyncNow();
      else resyncSoon();
    },
  });

  /**
   * 대신 처리 — 남의 할 일을 메모와 함께 끝낸다.
   *
   * 체크와 같이 **완료 표시는 낙관적으로** 한다(예전엔 시트가 서버 응답을 기다리며 버튼만
   * 잠겨 있었다). 메모는 작성자 조인이 필요해서 응답 뒤 바로 맞춘다.
   */
  const handOff = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todo: Todo; note: string; actorId: string }) => {
      const res = await handleForMember(input.todo.id, input.note);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      markTodoPending(input.todo.id);
      return {
        snapshot: await patch(todos =>
          todos.map(t =>
            t.id === input.todo.id
              ? {
                  ...t,
                  status: 'done' as const,
                  handled_by: input.actorId,
                  completed_at: new Date().toISOString(),
                  owner_seen_at: null,
                }
              : t
          )
        ),
      };
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSuccess: () => showMsg(t('handledForMember'), 'success'),
    onSettled: (_data, _error, input) => {
      clearTodoPending(input.todo.id);
      resyncNow();
    },
  });

  /**
   * 남이 끝낸 내 할 일 확인 — 맨 위 고정을 풀고 완료 구역으로 내린다.
   * 체크처럼 누르는 동작이라 체크와 같이 낙관적으로 내린다.
   */
  const acknowledge = useMutation({
    networkMode: 'always',
    mutationFn: async (todo: Todo) => {
      const res = await acknowledgeHandled(todo.id);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async todo => {
      markTodoPending(todo.id);
      const seenAt = new Date().toISOString();
      return {
        snapshot: await patch(todos =>
          todos.map(t => (t.id === todo.id ? { ...t, owner_seen_at: seenAt } : t))
        ),
      };
    },
    onError: (error: Error, _todo, context) => rollback(context?.snapshot, error),
    onSettled: (_data, _error, todo) => settle(todo.id),
  });

  /*
    메모도 **낙관적으로** 그린다. 예전엔 작성자 이름·아바타 조인이 필요하다는 이유로 서버 응답을
    기다렸는데, 그 셋은 이미 멤버 캐시(`boardKeys.members`)에 있다 — 보내기를 누르고 0.5~1초 뒤에야
    메모가 뜨던 게 "버튼이 느리다"의 한 갈래였다.
    id는 서버가 정하므로 임시 id로 그렸다가 응답이 오면 진짜 행으로 바꾼다. 그 사이 실시간으로
    재조회가 먼저 끝나면 임시 행은 서버 목록에 덮여 저절로 사라진다(바꿀 대상이 없으면 그냥 둔다).
  */
  const addNote = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todoId: string; content: string; authorId: string }) => {
      const res = await addTodoNote(input.todoId, input.content);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => {
      const tempId = `pending-${crypto.randomUUID()}`; // isPendingNote가 이 접두어를 본다
      const me = queryClient
        .getQueryData<MemberSummary[]>(boardKeys.members(orgId ?? ''))
        ?.find(m => m.user_id === input.authorId);
      const optimistic: TodoNote = {
        id: tempId,
        todo_id: input.todoId,
        author_id: input.authorId,
        content: input.content,
        created_at: new Date().toISOString(),
        author_name: me?.display_name,
        author_color: me?.avatar_color ?? null,
        author_avatar_url: me?.avatar_url ?? null,
      };
      const snapshot = await patch(todos =>
        todos.map(t => (t.id === input.todoId ? { ...t, notes: [...(t.notes ?? []), optimistic] } : t))
      );
      return { snapshot, tempId };
    },
    onSuccess: (saved, input, context) => {
      queryClient.setQueryData<Todo[]>(key, old =>
        old?.map(t =>
          t.id === input.todoId
            ? { ...t, notes: t.notes?.map(n => (n.id === context?.tempId ? { ...n, ...saved } : n)) }
            : t
        )
      );
    },
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: resyncSoon,
  });

  // 내용만 바뀌고 작성자·아바타는 그대로라 addNote와 달리 낙관적으로 반영할 수 있다.
  const editNote = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todoId: string; noteId: string; content: string }) => {
      const res = await updateTodoNote(input.noteId, input.content);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onMutate: async input => ({
      snapshot: await patch(todos =>
        todos.map(t =>
          t.id === input.todoId
            ? {
                ...t,
                notes: t.notes?.map(n =>
                  n.id === input.noteId ? { ...n, content: input.content } : n
                ),
              }
            : t
        )
      ),
    }),
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: resyncSoon,
  });

  // 하드 삭제라 되돌릴 수 없다 — 짧은 메모 한 줄이라 할 일 삭제와 달리 실행취소 토스트 없이 바로 지운다.
  const deleteNote = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todoId: string; noteId: string }) => {
      const res = await deleteTodoNote(input.noteId);
      if (!res.success) throw new Error(res.error);
      return input;
    },
    onMutate: async input => ({
      snapshot: await patch(todos =>
        todos.map(t =>
          t.id === input.todoId
            ? { ...t, notes: t.notes?.filter(n => n.id !== input.noteId) }
            : t
        )
      ),
    }),
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: (_data, _error, input) => settle(input.todoId),
  });

  // 보드 캐시는 컬럼별이 아니라 조직 전체의 flat한 목록 하나다 — 여러 컬럼에 걸쳐
  // 보이는 건 렌더할 때 파생되는 그룹핑일 뿐이라, participant_ids 하나만 patch하면
  // 어느 컬럼에서 눌러도 즉시 반영된다.
  const join = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todoId: string; userId: string }) => {
      const res = await joinTodo(input.todoId);
      if (!res.success) throw new Error(res.error);
    },
    onMutate: async input => ({
      snapshot: await patch(todos =>
        todos.map(t =>
          t.id === input.todoId
            ? { ...t, participant_ids: [...new Set([...(t.participant_ids ?? []), input.userId])] }
            : t
        )
      ),
    }),
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: resyncSoon,
  });

  const leave = useMutation({
    networkMode: 'always',
    mutationFn: async (input: { todoId: string; userId: string }) => {
      const res = await leaveTodo(input.todoId);
      if (!res.success) throw new Error(res.error);
    },
    onMutate: async input => ({
      snapshot: await patch(todos =>
        todos.map(t =>
          t.id === input.todoId
            ? { ...t, participant_ids: (t.participant_ids ?? []).filter(id => id !== input.userId) }
            : t
        )
      ),
    }),
    onError: (error: Error, _input, context) => rollback(context?.snapshot, error),
    onSettled: resyncSoon,
  });

  return {
    create,
    toggleStatus,
    edit,
    remove,
    restore,
    reorder,
    give,
    handOff,
    acknowledge,
    addNote,
    editNote,
    deleteNote,
    join,
    leave,
  };
}
