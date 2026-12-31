'use client';

import { forwardRef, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, Reorder } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { useTodoMutations } from '@/hooks/useTodoMutations';
import { useFrequentTodos } from '@/hooks/useOrgBoard';
import { frequentKey } from '@/lib/frequent-todos';
import { showMsg } from '@/lib/toast';
import { isAwaitingOwner } from '@/lib/todo-ack';
import { cn, todayKST } from '@/lib/utils';
import { DuePill } from '@/components/DuePill';
import { Avatar } from '@/components/Avatar';
import { PhotoZoomButton } from '@/components/PhotoViewer';
import { Badge, Input } from '@/components/ui';
import type { MemberSummary, Todo } from '@/types/db';
import type { TypingUser } from '@/hooks/useTypingPresence';
import type { FocusUser } from '@/hooks/useFocusPresence';
import TodoCard from './TodoCard';

interface Props {
  member: MemberSummary;
  todos: Todo[];
  orgId: string;
  currentUserId: string;
  isManager: boolean;
  members: MemberSummary[];
  showDone: boolean;
  /**
   * 이 사람이 완료한 할 일의 **총** 개수.
   *
   * `todos`에는 서버가 최근 20개까지만 실어 보낸다(보드 조회를 유계로 두려고).
   * 그래서 `todos`로 센 완료 개수는 "받은 만큼"이지 "끝낸 만큼"이 아니다 —
   * 머리의 요약 숫자는 이 값으로 말해야 맞는다.
   */
  doneTotal: number;
  /** 지금 펼쳐 둔 할 일. 보드 전체에서 하나만 열린다 */
  openTodoId: string | null;
  onToggleOpen: (todoId: string) => void;
  onHandoff: (todo: Todo) => void;
  onGive: (todo: Todo) => void;
  /** 할 일 id별 입력 중인 다른 멤버 목록 */
  typingByTodoId: Map<string, TypingUser[]>;
  onTyping: (todoId: string, field: 'title' | 'note') => void;
  /** 할 일 id별로 지금 카드를 펼쳐서 보고 있는 다른 멤버 목록 */
  focusByTodoId: Map<string, FocusUser[]>;
  className?: string;
}

/** 완료 항목을 접기 전에 보여 줄 개수. 최근 끝낸 몇 개만 보이면 충분하다 */
const VISIBLE_DONE = 3;

const MemberColumn = forwardRef<HTMLElement, Props>(function MemberColumn(
  {
    member,
    todos,
    orgId,
    currentUserId,
    isManager,
    members,
    showDone,
    doneTotal,
    openTodoId,
    onToggleOpen,
    onHandoff,
    onGive,
    typingByTodoId,
    onTyping,
    focusByTodoId,
    className,
  },
  ref
) {
  const t = useTranslations('board.column');
  const tRole = useTranslations('appshell');
  const tToast = useTranslations('toast');
  const [title, setTitle] = useState('');
  const [showAllDone, setShowAllDone] = useState(false);
  // 마감은 오늘이 기본 — 대부분 오늘 할 일이다. 기본값이 무엇인지는 알약에 늘 적혀 있다.
  // 고르기 전에는 날짜를 박아 두지 않는다 — 켜 둔 채 자정을 넘기면 어제 날짜로 저장됐다.
  const [pickedDue, setPickedDue] = useState<string | null | undefined>(undefined);
  const due = pickedDue === undefined ? todayKST() : pickedDue;
  const [dueOpen, setDueOpen] = useState(false);
  const { create, reorder } = useTodoMutations(orgId);
  // 추가 칸 안(입력·추천·마감 알약)에 포커스가 있는 동안만 추천을 띄운다
  const [formFocused, setFormFocused] = useState(false);
  // 조직 단위 쿼리라 컬럼이 몇 개든 요청은 한 번이다
  const frequent = useFrequentTodos(orgId);

  const isMine = member.user_id === currentUserId;

  /*
    급한 것부터 위로: 지난 마감 → 오늘 → 나중 → 마감 없음.
    마감이 같으면 나중에 넣은 것이 위로 온다(position은 새 할 일일수록 작다).
    완료한 일은 맨 아래에 최근 끝낸 순으로 쌓는다 — 방금 뭘 끝냈는지가 먼저 보여야 한다.
  */
  const { open, done, awaiting } = useMemo(() => {
    const openList = todos
      .filter(t => t.status !== 'done')
      .sort((a, b) => {
        if (a.due_date !== b.due_date) {
          // 마감 없는 건 급할 게 없으니 맨 뒤로
          if (!a.due_date) return 1;
          if (!b.due_date) return -1;
          return a.due_date < b.due_date ? -1 : 1;
        }
        return a.position - b.position;
      });

    const doneList = todos
      .filter(t => t.status === 'done')
      .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));

    /*
      남이 대신 끝냈는데 내가 아직 확인 안 한 내 할 일은 **맨 위**에 고정한다 — 미완료보다도 위.
      푸시를 놓치고 다시 들어오면 완료 구역 어딘가에 묻혀 해결된 줄도 모른다.
      내 컬럼에서만이다(같이하기로 남의 컬럼에도 뜨지만, 확인은 주인이 하는 것이다).
      완료 숨김 설정과 무관하게 보인다 — 확인 전에는 숨기면 안 되는 카드다.
    */
    const awaitingList = isMine
      ? doneList.filter(t => t.owner_id === currentUserId && isAwaitingOwner(t))
      : [];
    const awaitingIds = new Set(awaitingList.map(t => t.id));

    return {
      open: openList,
      done: doneList.filter(t => !awaitingIds.has(t.id)),
      awaiting: awaitingList,
    };
  }, [todos, isMine, currentUserId]);

  /*
    기본 정렬은 날짜순(open)이지만, 꾹 눌러 드래그하면 그 순간만은 이 손끝 순서가
    진실이다 — 서버 값을 매 프레임 반영하면 드래그 중에 카드가 도로 튀어 돌아간다.
    open의 id 구성이 바뀌면(새로 추가·삭제·마감일 변경) 그때만 다시 맞춘다.
  */
  const [order, setOrder] = useState<string[]>(() => open.map(t => t.id));
  useEffect(() => {
    setOrder(open.map(t => t.id));
  }, [open]);

  const todoById = useMemo(() => new Map(open.map(t => [t.id, t])), [open]);
  const orderedOpen = useMemo(
    () => order.map(id => todoById.get(id)).filter((t): t is Todo => Boolean(t)),
    [order, todoById]
  );

  /*
    프레이머가 드래그 중 계산한 새 순서를 그대로 받아들이지 않는다 — 같은 마감일 그룹
    안에서 자리 하나만 바뀐 경우에만 받아들인다. 두 자리 이상이 한꺼번에 바뀌었거나
    마감일이 다른 두 항목이 자리를 바꾸려 하면 무시해서, 드래그가 그 마감일 그룹의
    경계를 넘지 못하게 막는다(넘어가려 해도 손끝을 따라 잠깐 움직일 뿐 자리는 안 바뀐다).
  */
  function handleReorder(newOrder: string[]) {
    const changed: number[] = [];
    for (let i = 0; i < newOrder.length; i += 1) {
      if (newOrder[i] !== order[i]) changed.push(i);
    }
    if (changed.length !== 2) return;
    const [i, j] = changed;
    if (todoById.get(newOrder[i])?.due_date !== todoById.get(newOrder[j])?.due_date) return;
    setOrder(newOrder);
  }

  /** 손을 놓았을 때 — 새 이웃 두 개의 position 평균으로 서버에 반영한다 */
  function commitReorder(todoId: string) {
    const idx = order.indexOf(todoId);
    if (idx === -1) return;
    const prevPos = order[idx - 1] ? todoById.get(order[idx - 1])?.position : undefined;
    const nextPos = order[idx + 1] ? todoById.get(order[idx + 1])?.position : undefined;
    if (prevPos === undefined && nextPos === undefined) return;
    const position =
      prevPos === undefined
        ? nextPos! - 1
        : nextPos === undefined
          ? prevPos + 1
          : (prevPos + nextPos) / 2;
    if (todoById.get(todoId)?.position === position) return;
    reorder.mutate({ todoId, position });
  }

  /*
    완료가 쌓이면 컬럼을 통째로 잠식해서 남은 일이 스크롤 밖으로 밀린다.
    최근 끝낸 몇 개만 두고 나머지는 접는다 — 지우는 게 아니라 접는 것이라 언제든 펼 수 있다.
  */
  /*
    **접힌 것과 안 받아 온 것을 섞지 않는다.**

    `hiddenDone`은 이미 받아 둔 완료 중 접혀 있는 개수 — 버튼을 누르면 그 자리에서 펼쳐진다.
    `notLoadedDone`은 서버가 아예 안 보낸 옛날 완료의 개수(사람당 최근 20개까지만 온다) —
    펼칠 수 있는 것이 아니다. 둘을 더해 한 버튼에 적으면 눌러도 그만큼 안 나온다.
    그래서 버튼은 펼칠 수 있는 것만 세고, 나머지는 눌리지 않는 한 줄로 사실만 적는다.
  */
  const notLoadedDone = Math.max(0, doneTotal - done.length - awaiting.length);
  /*
    자주 하는 일 추천 — 이 컬럼 주인이 3번 이상 끝낸 일.
    지금 남아 있는 일은 뺀다(이미 목록에 있는 걸 또 추가하라고 할 이유가 없다).
    글자를 치고 있으면 그 글자가 들어간 것만 남긴다 — 자동 완성처럼 쓴다.
  */
  const suggestions = useMemo(() => {
    const list = frequent.data?.[member.user_id] ?? [];
    if (list.length === 0) return [];
    const openKeys = new Set(open.map(t => frequentKey(t.title)));
    const typed = frequentKey(title);
    return list
      .filter(f => {
        const key = frequentKey(f.title);
        if (openKeys.has(key)) return false;
        return !typed || (key.includes(typed) && key !== typed);
      })
      .slice(0, 5);
  }, [frequent.data, member.user_id, open, title]);
  const showSuggestions = formFocused && !dueOpen && suggestions.length > 0;

  /*
    화면에 있는 것보다 적게 말하지 않는다. 내가 방금 체크한 할 일은 낙관적으로 이미
    완료 목록에 들어가 있는데 `doneTotal`은 다음 재조회 때 따라온다 — 그동안 "완료 5"라고
    적으면서 카드는 6장 보이는 순간이 생긴다.
  */
  const doneTotalShown = Math.max(doneTotal, done.length + awaiting.length);
  const hiddenDone = showDone && !showAllDone ? Math.max(0, done.length - VISIBLE_DONE) : 0;
  const visible = [
    ...awaiting,
    ...orderedOpen,
    ...(showDone ? (showAllDone ? done : done.slice(0, VISIBLE_DONE)) : []),
  ];

  /*
    입력칸은 서버를 기다리지 않고 바로 비운다. 카드는 낙관적으로 이미 컬럼 맨 위에 있고,
    실패하면 useTodoMutations가 되돌리면서 이유를 토스트로 알린다 —
    왕복 300~700ms 동안 손이 멈춰 있던 게 "렉"의 정체였다.
  */
  function add(e: React.FormEvent) {
    e.preventDefault();
    addTitle(title.trim());
  }

  function addTitle(value: string) {
    if (!value) return;

    const now = new Date().toISOString();
    const input = {
      orgId,
      todo: {
        id: crypto.randomUUID(),
        org_id: orgId,
        owner_id: member.user_id,
        title: value,
        status: 'todo' as const,
        // 그릴 때 값이 아니라 지금의 오늘 — 밤새 켜 둔 화면은 아직 어제를 들고 있다
        due_date: pickedDue === undefined ? todayKST() : pickedDue,
        // 서버도 "맨 위 position - 1"을 쓴다. 정확한 값은 응답·실시간으로 곧 맞춰지고,
        // 그 전까지는 어느 카드보다 작기만 하면 맨 위에 놓인다.
        position: Math.min(0, ...todos.map(t => t.position)) - 1,
        created_by: currentUserId,
        handled_by: null,
        completed_at: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        notes: [],
        participant_ids: [],
      },
    };
    // 저장에 실패하면 적은 글을 돌려준다. 그 사이 새로 적기 시작했으면 덮지 않는다.
    // mutate의 onError는 연달아 부르면 마지막 것만 불려서 promise로 받는다
    create.mutateAsync(input).catch(() => {
      setTitle(current => current || value);
      setPickedDue(current => (current === undefined ? pickedDue : current));
    });

    setTitle('');
    setPickedDue(undefined);
    setDueOpen(false);
    if (!isMine) showMsg(tToast('addedToMemberList', { name: member.display_name }), 'success');
  }

  return (
    <section
      ref={ref}
      className={cn(
        /*
          컬럼은 카드가 아니라 **레인**이다 — 반투명 흰 면에 가는 안쪽 선만 둔다.
          그 안의 할 일 카드가 불투명한 흰색 + 그림자로 떠야 해서, 컬럼까지 흰 카드로 칠하면
          흰 위에 흰이 겹쳐 카드 경계가 사라진다. 위쪽 시간대 빛도 이 면을 통과해 비친다.
        */
        'flex flex-col rounded-[28px] bg-surface/45 shadow-[inset_0_0_0_1px_var(--glass-border)]',
        // 캐러셀에서는 컬럼이 뷰포트 높이를 채우고 내부만 스크롤한다.
        // 대시보드에서는 내용만큼만 자라고 페이지가 통째로 스크롤된다.
        'snap-col h-full shrink-0 overflow-hidden',
        isMine && 'bg-surface/70',
        className
      )}
    >
      <header className="flex items-center gap-2.5 px-4 pt-4 pb-3 no-select">
        {/* 사진이 있으면 눌러서 크게 본다 — 겹쳐 놓은 버튼이라 머리줄 높이는 그대로다 */}
        <span className="relative inline-flex shrink-0">
          <Avatar
            name={member.display_name}
            color={member.avatar_color}
            imageUrl={member.avatar_url}
            seed={member.user_id}
          />
          <PhotoZoomButton url={member.avatar_url} name={member.display_name} className="-inset-1.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-bold leading-6 text-ink sm:text-[16px]">
            {member.display_name}
            {isMine && (
              <span className="ml-1 text-[12px] font-normal text-ink-muted">{t('me')}</span>
            )}
          </p>
          <p className="text-[12px] tabular-nums text-ink-muted">
            {t('summaryOpen', { count: open.length })}
            {/* 받은 개수가 아니라 **끝낸 개수** — 상한에 걸려 안 온 것까지 센다 */}
            {doneTotalShown > 0 && t('summaryDone', { count: doneTotalShown })}
          </p>
        </div>
        {member.role !== 'member' && (
          <Badge>{member.role === 'owner' ? tRole('roleOwner') : tRole('roleAdmin')}</Badge>
        )}
      </header>

      {/*
        추가 칸은 **높이가 변하지 않는다.**

        예전에는 글자를 넣는 순간 날짜 레일과 [추가] 버튼이 아래에서 솟아나 목록을 100px쯤
        밀어냈다. 한 글자 치는 동작에 화면이 그만큼 움직이니 방금 보던 카드를 매번 다시
        찾아야 했다. 지금은 보내기 버튼이 입력칸 **안에** 있어서 글자가 있든 없든 줄 수가
        같고, 마감일은 그 아래 알약 한 줄이 늘 지키고 있다(눌렀을 때만 레일이 열린다).

        추가하는 데 드는 손은 "치고 Enter" 한 번이다. 날짜를 바꿀 때만 두 번 더 든다.
      */}
      <form
        onSubmit={add}
        // 포커스가 칸 안(입력 → 추천 칩 → 마감 알약)에서 옮겨 다니는 동안은 계속 떠 있어야 한다
        onFocus={() => setFormFocused(true)}
        onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFormFocused(false);
        }}
        className="relative flex flex-col gap-1.5 px-3 pb-3"
      >
        <div className="relative">
          <Input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={
              isMine
                ? t('addPlaceholderMine')
                : t('addPlaceholderOther', { name: member.display_name })
            }
            maxLength={500}
            enterKeyHint="done"
            // 흰 알약 입력창 + 오른쪽 끝 검정 원 버튼. 레인 위에서 한 단 떠 있어야 "여기에 적는다"가 보인다
            className="h-12 rounded-full bg-surface pl-4 pr-12 shadow-level-1 sm:h-10 sm:pr-11"
          />
          {/*
            비어 있을 때도 자리를 지킨다(숨기면 다시 줄 높이가 흔들린다).
            대신 눌러도 아무 일이 없다는 걸 흐린 색과 disabled로 알린다.
          */}
          <button
            type="submit"
            disabled={!title.trim()}
            aria-label={t('addButton')}
            className={cn(
              'absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full sm:right-1 sm:size-8',
              'transition-[background-color,color,transform] duration-150 active:scale-90',
              title.trim() ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-ink-faint'
            )}
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                d="M8 13V3.5M8 3.5 4 7.5M8 3.5l4 4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        <DuePill
          value={due}
          onChange={setPickedDue}
          open={dueOpen}
          onOpenChange={setDueOpen}
          railClassName="-mx-3 px-3"
        />

        {/*
          자주 하는 일 추천.

          **목록을 밀어내지 않고 그 위에 뜬다.** 이 추가 칸은 높이가 변하지 않게 만든 것이라
          (위 주석) 추천도 자리를 차지하면 안 된다 — 포커스가 있는 동안만 카드 위에 덮인다.

          칩을 누를 때 입력칸 포커스를 뺏기면 그 순간 추천이 닫혀 클릭이 허공에 떨어진다.
          그래서 누르기 시작할 때 기본 동작(포커스 이동)을 막는다. 같은 form 안이라
          `useDismissKeyboardOnOutsideTouch`도 키보드를 내리지 않는다.
        */}
        {showSuggestions && (
          <div className="absolute inset-x-3 top-full z-20 -mt-1 rounded-3xl glass-strong p-3">
            <p className="px-1 pb-1.5 text-[12px] font-medium text-ink-muted no-select">
              {t('frequentTitle')}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {suggestions.map(f => (
                <li key={f.title}>
                  <button
                    type="button"
                    onPointerDown={e => e.preventDefault()}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => addTitle(f.title)}
                    className="flex max-w-full items-center gap-1 rounded-full bg-accent-soft px-3.5 py-2 text-[14px] text-ink transition-[transform,background-color] duration-150 active:scale-95 pointer-fine:hover:bg-hairline sm:py-1.5 sm:text-[13px]"
                  >
                    <span className="truncate">{f.title}</span>
                    <span className="shrink-0 text-[12px] text-ink-muted">
                      {t('frequentCount', { count: f.count })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>

      {/*
        컬럼은 화면 끝까지 내려가고 하단 탭바(알약)가 그 위에 뜬다 —
        마지막 카드가 알약 밑에 영영 갇히지 않도록 스크롤 영역 아래를 그만큼 비운다.
        쌓기(대시보드)일 때는 이 상자가 스크롤 컨테이너가 아니라 격자가 대신 비운다.
      */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 pb-tabbar">
        {/*
          Reorder.Group은 이 안의 Reorder.Item(드래그 가능한 카드)에게 컨텍스트만 대 준다 —
          AnimatePresence의 직접 자식은 여전히 TodoCard 하나하나라서, 할 일을 지울 때의
          퇴장 애니메이션이 그대로 유지된다. 완료 항목은 Reorder.Item이 아니므로
          values에 넣지 않는다(대시보드에서는 draggable 자체를 꺼서 아예 관여하지 않는다).
        */}
        <Reorder.Group
          // 목록은 여기다 — ul과 li 사이에 div가 끼면 VoiceOver가 "목록 5개 중 1"을 못 읽는다
          as="ul"
          axis="y"
          className="contents"
          values={order}
          onReorder={handleReorder}
        >
          <AnimatePresence initial={false}>
            {visible.map(todo => (
              <TodoCard
                key={todo.id}
                todo={todo}
                // 컬럼 소속(isMine)과 실제 소유권은 다르다 — 같이하기로 참여한 할 일은
                // 내 컬럼에 뜨지만 주인은 따로 있다. 여길 컬럼 기준으로 두면 참여자가
                // 남의 할 일을 수정·삭제할 수 있는 권한 버그가 생긴다.
                isMine={todo.owner_id === currentUserId}
                members={members}
                currentUserId={currentUserId}
                isManager={isManager}
                open={openTodoId === todo.id}
                onToggleOpen={() => onToggleOpen(todo.id)}
                onHandoff={onHandoff}
                onGive={onGive}
                typingUsers={typingByTodoId.get(todo.id)}
                onTyping={onTyping}
                focusUsers={focusByTodoId.get(todo.id)}
                draggable={todo.status !== 'done'}
                onReorderCommit={() => commitReorder(todo.id)}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>

        {hiddenDone > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowAllDone(true)}
              className="w-full rounded-full py-2.5 text-caption font-medium text-ink-muted transition-colors active:bg-accent-soft pointer-fine:hover:bg-accent-soft"
            >
              {t('showMoreDone', { count: hiddenDone })}
            </button>
          </div>
        )}

        {showDone && showAllDone && notLoadedDone > 0 && (
          <div className="px-1 pt-1 text-center text-caption text-ink-muted">
            {t('olderDoneNotLoaded', { count: notLoadedDone })}
          </div>
        )}

        {showDone && showAllDone && done.length > VISIBLE_DONE && (
          <div>
            <button
              type="button"
              onClick={() => setShowAllDone(false)}
              className="w-full rounded-full py-2.5 text-caption font-medium text-ink-muted transition-colors active:bg-accent-soft pointer-fine:hover:bg-accent-soft"
            >
              {t('collapseDone')}
            </button>
          </div>
        )}

        {visible.length === 0 && (
          <div className="rounded-3xl border border-dashed border-hairline-strong px-3 py-8 text-center text-caption text-ink-muted">
            {isMine ? t('emptyMine') : t('emptyOther')}
          </div>
        )}
      </div>
    </section>
  );
});

export default MemberColumn;
