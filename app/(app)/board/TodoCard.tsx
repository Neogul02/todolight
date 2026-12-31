'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion, Reorder, useDragControls, useReducedMotion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';
import { isPendingNote, useTodoMutations } from '@/hooks/useTodoMutations';
import { useOutsideClick, useOutsideClickGroup } from '@/hooks/useOutsideClick';
import { caretToEnd } from '@/lib/forms';
import {
  cn,
  dueState,
  showDueBadge,
  formatKSTTime,
  formatRelativeDay,
  subjectParticle,
} from '@/lib/utils';
import { getAvatarColor } from '@/lib/avatar';
import { isAwaitingOwner } from '@/lib/todo-ack';
import { vibrateTick } from '@/lib/haptics';
import { Avatar } from '@/components/Avatar';
import { DuePill } from '@/components/DuePill';
import { Linkify } from '@/components/Linkify';
import { Badge, Button, Input } from '@/components/ui';
import type { Locale } from '@/lib/locales';
import type { MemberSummary, Todo } from '@/types/db';
import type { TypingUser } from '@/hooks/useTypingPresence';
import type { FocusUser } from '@/hooks/useFocusPresence';

const DUE_TONE = {
  overdue: 'neutral', // 카드엔 안 뜬다(showDueBadge) — 남겨 둔 건 타입 때문
  today: 'warning',
  upcoming: 'neutral',
  none: 'neutral',
} as const;

/** 이만큼 누르고 있으면 탭이 아니라 순서 바꾸기로 친다 */
const LONG_PRESS_MS = 450;
/** 이보다 더 움직이면 누른 게 아니라 스크롤하려는 것 — 순서 바꾸기를 취소한다 */
const PRESS_SLOP_PX = 6;

export default function TodoCard({
  todo,
  isMine,
  members,
  currentUserId,
  isManager,
  open,
  onToggleOpen,
  onHandoff,
  onGive,
  typingUsers,
  onTyping,
  focusUsers,
  draggable = false,
  onReorderCommit,
}: {
  todo: Todo;
  isMine: boolean;
  members: MemberSummary[];
  currentUserId: string;
  isManager: boolean;
  /** 보드 전체에서 하나만 펼쳐진다 — 상태는 위에서 관리한다 */
  open: boolean;
  onToggleOpen: () => void;
  onHandoff: (todo: Todo) => void;
  /** 넘기기 시트를 연다 — 시트는 카드 바깥(BoardPane)에서 그린다 */
  onGive: (todo: Todo) => void;
  /** 지금 이 할 일의 제목/메모를 입력 중인 다른 멤버들 */
  typingUsers?: TypingUser[];
  onTyping: (todoId: string, field: 'title' | 'note') => void;
  /** 지금 이 카드를 펼쳐서 보고 있는 다른 멤버들 */
  focusUsers?: FocusUser[];
  /** 제목 칸을 꾹 눌러 같은 마감일 그룹 안에서 순서를 바꿀 수 있는지 — 완료 항목·대시보드에서는 끈다 */
  draggable?: boolean;
  /** 드래그를 놓았을 때 새 위치를 서버에 반영하라는 신호 */
  onReorderCommit?: () => void;
}) {
  const locale = useLocale() as Locale;
  const t = useTranslations('board');
  const reduceMotion = useReducedMotion();
  // 체크 표시를 "그리는" 건 이 카드에서 방금 끝냈을 때뿐이다 — 이미 끝난 카드가 화면에
  // 올라올 때마다 체크가 일제히 그려지면 보드를 열 때마다 완료 목록이 번쩍인다.
  const [justDone, setJustDone] = useState(false);
  const { toggleStatus, remove, acknowledge } = useTodoMutations(todo.org_id);
  const busy = toggleStatus.isPending || remove.isPending || acknowledge.isPending;
  const participantIds = todo.participant_ids ?? [];

  const done = todo.status === 'done';
  const handler = todo.handled_by ? members.find(m => m.user_id === todo.handled_by) : null;
  const handledByOther = done && todo.handled_by && todo.handled_by !== todo.owner_id;
  /*
    남이 대신 끝냈는데 내가 아직 못 본 내 할 일 — 컬럼 맨 위에 고정돼 있다(MemberColumn).
    푸시를 놓치면 해결된 줄도 모르니, 체크를 한 번 더 눌러 "봤다"를 남겨야 내려간다.
    주인 본인 화면에서만이다 — 남들에게는 여느 완료 카드다.
  */
  const awaitingAck = isMine && isAwaitingOwner(todo);
  /** 대신 처리할 때 남긴 메모(필수다) — 무엇을 어떻게 했는지가 여기 있다 */
  const handlerNote = awaitingAck
    ? [...(todo.notes ?? [])].reverse().find(n => n.author_id === todo.handled_by)
    : undefined;
  /*
    주인이 직접 넣은 게 아니면 누가 부탁한 것이다.
    "이거 왜 내 목록에 있지"를 카드에서 바로 알 수 있어야 한다 — 추가할 때 뜬 토스트는
    금방 사라지고, 남의 컬럼에 꽂아 넣은 사람 말고는 아무도 그 토스트를 못 본다.
  */
  /*
    넘겨받은 할 일이면 부탁 배지 대신 넘김 배지를 띄운다 — A가 부탁한 걸 B가 나에게 넘겼다면
    내 목록에 넣은 사람은 B다. "A가 부탁"을 띄우면 A에게 물어보러 가게 된다.
  */
  const givenByOther = Boolean(todo.given_by) && todo.given_by !== todo.owner_id;
  const askedByOther = !givenByOther && todo.created_by !== todo.owner_id;
  const requester = askedByOther ? members.find(m => m.user_id === todo.created_by) : undefined;
  const giver = givenByOther ? members.find(m => m.user_id === todo.given_by) : undefined;

  /**
   * "최진형이 부탁" / "Requested by Jinhyung" — 한국어는 받침에 따라 조사가 갈려서
   * ICU 메시지 하나로 표현할 수 없다. 로케일에 따라 아예 다른 문장 구조를 쓴다.
   */
  const requestedByText = (name: string) =>
    locale === 'ko' ? `${name}${subjectParticle(name)} 부탁` : t('card.requestedBy', { name });
  const givenByText = (name: string) =>
    locale === 'ko' ? `${name}${subjectParticle(name)} 넘김` : t('card.givenBy', { name });
  const awaitingAckText = (name: string) =>
    locale === 'ko'
      ? `${name}${subjectParticle(name)} 대신 끝냈어요`
      : t('card.awaitingAck', { name });
  const handledByText = (name: string) =>
    locale === 'ko'
      ? `${name}${subjectParticle(name)} 대신 처리`
      : t('card.handledByOther', { name });

  const requesterName = requester?.display_name ?? t('someone');
  const handlerName = handler?.display_name ?? t('someone');
  // 끝낸 일은 늦었다고 하지 않는다 — 마감은 회색 날짜로만 남긴다
  const isDone = todo.status === 'done';
  const due = isDone ? 'none' : dueState(todo.due_date);
  const canRemove = isMine || todo.created_by === currentUserId || isManager;

  function toggleDone() {
    // 확인 대기 카드의 체크는 "봤다" — 완료를 풀지 않는다. 그 뒤의 체크부터 예전처럼 되돌리기다.
    if (awaitingAck) {
      vibrateTick();
      acknowledge.mutate(todo);
      return;
    }
    // 남의 할 일을 완료로 바꾸는 건 "대신 처리" — 메모를 반드시 받는다.
    if (!done && !isMine) {
      onHandoff(todo);
      return;
    }
    if (!done) vibrateTick();
    setJustDone(!done);
    toggleStatus.mutate({ todo, next: done ? 'todo' : 'done', actorId: currentUserId });
  }

  /*
    제목은 늘 여닫기만 한다 — 예전엔 열린 상태에서 제목을 한 번 더 누르면 바로 편집 폼으로
    덮어써서, 편집을 취소해도 카드가 펼쳐진 채로 남고 접을 방법이 마땅치 않았다(제목을 눌러도
    또 편집으로 들어갈 뿐). 여닫기와 편집 진입을 분리해야 아코디언처럼 예측 가능해진다 —
    편집은 펼친 내용 안의 연필 아이콘으로 따로 들어간다(TodoCardOpenContent).
    편집 상태 자체도 그 컴포넌트 안에서만 산다 — 카드가 접히며 그 컴포넌트가 언마운트되면
    자동으로 초기화되니, "접혀도 편집 중이었다는 걸 기억해서 다시 열면 또 편집 화면"이 될
    여지가 아예 없다(effect로 상태를 되돌리는 것보다 이쪽이 React가 권장하는 방식이다).
  */
  function handleTitleClick() {
    // 꾹 눌러 순서를 바꾼 직후에는 손을 뗀 자리에서 클릭이 한 번 더 온다 — 그건 여닫기가 아니다.
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onToggleOpen();
  }

  /*
    제목 칸을 꾹 누르면 순서 바꾸기 모드로 들어간다. 체크박스·삭제 버튼에는 이 손잡이를
    달지 않는다 — 카드 아무 데나 누르면 다 드래그 후보가 되면 체크·삭제를 누르다 살짝
    오래 눌렸을 때도 카드가 들려 버린다.
    dragControls.start는 setTimeout 뒤에도 부를 수 있다 — 프레이머는 그 시점의 포인터가
    여전히 눌려 있기만 하면 그 이벤트로 드래그를 시작한다(공식 "손잡이" 패턴과 같다).
  */
  const dragControls = useDragControls();
  const [isDragging, setIsDragging] = useState(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  function clearPressTimer() {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function handleHandleDown(e: ReactPointerEvent) {
    if (!draggable || open) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pressOrigin.current = { x: e.clientX, y: e.clientY };
    clearPressTimer();
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      suppressClickRef.current = true;
      vibrateTick(20);
      dragControls.start(e);
    }, LONG_PRESS_MS);
  }

  function handleHandleMove(e: ReactPointerEvent) {
    const origin = pressOrigin.current;
    if (!origin || !pressTimer.current) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > PRESS_SLOP_PX) clearPressTimer();
  }

  function handleHandleUp() {
    clearPressTimer();
    pressOrigin.current = null;
  }

  const noteCount = todo.notes?.length ?? 0;

  /*
    펼쳐진 상태에서 카드 바깥을 클릭하면 접힌다. 닫혀 있을 땐 검사할 필요가 없다.
    같이하기로 참여한 할 일은 주인 컬럼과 참여자 컬럼에 동시에 두 인스턴스로 열리므로,
    "바깥"의 기준을 todo.id로 묶어 형제 인스턴스 안쪽 클릭까지 "안"으로 쳐 준다
    (안 그러면 메모 입력창을 누르는 순간 다른 컬럼의 인스턴스가 바깥 클릭으로 오인해
    둘 다 닫혀 버린다).
  */
  const cardRef = useRef<HTMLLIElement>(null);
  useOutsideClickGroup(cardRef, todo.id, open);
  useOutsideClick(cardRef, onToggleOpen, open, todo.id);

  /*
    완료 처리되는 순간 펼쳐 둔 카드는 접는다 — 메모를 쓰거나 수정하던 카드가 아니라
    "끝난 일" 목록으로 곧 내려갈 카드이므로, 펼친 채로 남겨 두면 이미 끝난 항목의
    입력창이 계속 보인다. 되살릴 때(완료→미완료)는 접지 않는다 — 다시 할 일로 돌아온
    카드는 계속 만지는 중일 수 있다. 이미 완료된 카드를 메모 확인차 펼친 경우는
    건드리지 않도록, "지금 막 완료된" 전이(false→true)일 때만 접는다.
  */
  const wasDoneRef = useRef(done);
  useEffect(() => {
    if (open && done && !wasDoneRef.current) onToggleOpen();
    wasDoneRef.current = done;
  }, [done, open, onToggleOpen]);

  const titleTypers = (typingUsers ?? []).filter(u => u.field === 'title');
  const noteTypers = (typingUsers ?? []).filter(u => u.field === 'note');
  const typingText = (users: TypingUser[]) =>
    t('card.typingIndicator', { name: users.map(u => u.displayName).join(', ') });

  /*
    노션처럼 — 지금 이 카드를 펼쳐서 보고 있는 다른 멤버를 테두리 + 아바타로 보여준다.
    본인 이벤트는 useFocusPresence가 이미 걸러 주므로 focusUsers는 항상 "남"이다.
    여러 명이 몰리면 테두리 색은 먼저 들어온 한 명만 쓴다 — 색이 계속 바뀌며 깜빡이는 것보다
    아바타를 겹쳐서 인원수를 보여주는 쪽이 덜 어지럽다.
  */
  const focusMembers = (focusUsers ?? [])
    .map(f => members.find(m => m.user_id === f.userId))
    .filter((m): m is MemberSummary => Boolean(m));
  const focusColor = focusMembers[0]
    ? getAvatarColor(focusMembers[0].avatar_color, focusMembers[0].user_id).bg
    : null;

  // 유리 카드. border를 떼고 glass-card의 inset 그림자에 맡긴다 — border는 1px이 요소
  // 크기에 더해져서, 체크박스·제목·X의 py-2로 맞춰 둔 터치 영역이 밀린다.
  // backdrop-filter를 못 쓰거나 투명도 줄이기를 켠 환경은 globals.css가 불투명으로 떨어뜨린다.
  const cardClassName = cn(
    'relative rounded-2xl px-3.5 py-2 transition-colors',
    // 남은 일만 그림자로 뜬다. 끝낸 일은 레인에 가라앉아 시선이 남은 일에 먼저 간다.
    // 확인 대기(남이 끝낸 내 일)는 끝났어도 남은 일처럼 띄우고 초록 테를 두른다
    done && !awaitingAck ? 'glass-card-alt' : 'glass-card shadow-level-1',
    awaitingAck && 'ring-2 ring-success/70',
    isDragging && 'shadow-level-2 z-20 scale-[1.02]'
  );

  const cardBody = (
    <>
      {focusColor && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-2xl border-2"
          style={{ borderColor: focusColor }}
          animate={reduceMotion ? { opacity: 1 } : { opacity: [1, 0.45, 1] }}
          transition={
            reduceMotion ? undefined : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }
          }
        />
      )}
      {focusMembers.length > 0 && (
        <div
          role="img"
          aria-label={t('card.viewingBadge', {
            names: focusMembers.map(m => m.display_name).join(', '),
          })}
          className="absolute -top-2 -right-2 flex -space-x-2"
        >
          {focusMembers.slice(0, 3).map(m => (
            <Avatar
              key={m.user_id}
              name={m.display_name}
              color={m.avatar_color}
              imageUrl={m.avatar_url}
              seed={m.user_id}
              size="sm"
              className="ring-2 ring-surface"
            />
          ))}
        </div>
      )}
      {/*
        체크 · 제목 · X 세 칸 모두 위쪽 패딩을 py-2로 맞춰서 첫 줄 기준선이 정확히 겹치게 한다.
        그 패딩이 곧 터치 영역이기도 하다 (아이콘 20px + 상하 8px = 36px).
        음수 마진으로 위치를 미세 조정하지 말 것 — 폰트가 바뀌면 바로 어긋난다.
      */}
      {awaitingAck && (
        <p className="flex flex-wrap items-center gap-x-1.5 pt-1.5 text-caption no-select">
          <span className="inline-flex items-center gap-1 font-semibold text-success">
            <PersonDot member={handler ?? undefined} fallbackId={todo.handled_by!} />
            {awaitingAckText(handlerName)}
          </span>
          <span className="text-ink-muted">{t('card.awaitingAckHint')}</span>
        </p>
      )}
      <div className="flex items-start">
        <button
          type="button"
          onClick={toggleDone}
          disabled={busy}
          aria-label={
            awaitingAck
              ? t('card.acknowledge')
              : done
                ? t('card.markUndone')
                : t('card.markDone')
          }
          // after: 카드 왼쪽 여백까지 누르는 자리로 쓴다 — 배치는 그대로 두고 폭만 30 → 44px
          className="relative shrink-0 py-2 pr-2.5 transition-transform after:absolute after:inset-y-0 after:-left-3.5 after:right-0 active:scale-90"
        >
          {/*
            원형 체크. 누르면 검정으로 차오르며 체크 표시가 그려진다 — 끝냈다는 대답이 손끝에서
            바로 보여야 한다(서버 왕복은 낙관적 반영이 가린다). 같은 순간 화면 위쪽 빛이 한 번
            밝아진다(useTodoMutations → pulseGlow). 모션 줄이기에서는 MotionConfig가 그리기를 건너뛴다.
          */}
          <span
            className={cn(
              'grid size-5 place-items-center rounded-full border-[1.5px] transition-[background-color,border-color] duration-150',
              // 확인 대기는 빈 칸으로 그린다 — "한 번 더 눌러야 하는 칸"이 눈에 보여야 한다
              awaitingAck
                ? 'border-success bg-success-soft pointer-fine:hover:border-ink-muted'
                : done
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-hairline-strong bg-surface pointer-fine:hover:border-ink-muted'
            )}
          >
            {done && !awaitingAck && (
              <svg
                viewBox="0 0 12 12"
                className="size-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <motion.path
                  d="M2.5 6.2 4.8 8.5 9.5 3.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={justDone && !reduceMotion ? { pathLength: 0 } : false}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                />
              </svg>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={handleTitleClick}
          onPointerDown={handleHandleDown}
          onPointerMove={handleHandleMove}
          onPointerUp={handleHandleUp}
          onPointerCancel={handleHandleUp}
          aria-expanded={open}
          // 꾹 눌러 드래그하는 손잡이다 — no-select 없으면 iOS가 그 자리 텍스트를 선택하고
          // 콜아웃을 띄워서 포인터 제스처가 pointercancel로 끊긴다(순서 바꾸기가 시작하다 만다).
          className={cn('min-w-0 flex-1 py-2 text-left', draggable && 'touch-pan-y no-select')}
        >
          <p
            className={cn(
              'text-body-sm break-words',
              awaitingAck
                ? 'text-ink-secondary line-through'
                : done
                  ? 'text-ink-faint line-through'
                  : 'text-ink'
            )}
          >
            {todo.title}
          </p>
          {handlerNote && (
            <p className="mt-1 line-clamp-2 break-words text-caption text-ink-secondary">
              “{handlerNote.content}”
            </p>
          )}

          {(showDueBadge(todo.due_date) ||
            askedByOther ||
            givenByOther ||
            handledByOther ||
            noteCount > 0 ||
            participantIds.length > 0 ||
            titleTypers.length > 0) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {titleTypers.length > 0 && <Badge>{typingText(titleTypers)}</Badge>}
              {showDueBadge(todo.due_date) && (
                <Badge tone={DUE_TONE[due]}>
                  {/* 영어 "today"를 문장 밖에서는 "Today"로 */}
                  <span className="inline-block first-letter:uppercase">
                    {formatRelativeDay(`${todo.due_date}T00:00:00Z`, locale)}
                  </span>
                </Badge>
              )}
              {askedByOther && (
                <Badge className="pl-0.5">
                  <PersonDot member={requester} fallbackId={todo.created_by} />
                  {requestedByText(requesterName)}
                </Badge>
              )}
              {givenByOther && (
                <Badge className="pl-0.5">
                  <PersonDot member={giver} fallbackId={todo.given_by!} />
                  {givenByText(giver?.display_name ?? t('someone'))}
                </Badge>
              )}
              {handledByOther && !awaitingAck && (
                <Badge tone="success" className="pl-0.5">
                  <PersonDot member={handler ?? undefined} fallbackId={todo.handled_by!} />
                  {handledByText(handlerName)}
                </Badge>
              )}
              {noteCount > 0 && <Badge>{t('card.notesCount', { count: noteCount })}</Badge>}
              {/* 같이하는 사람들 — 주인 컬럼·참여자 컬럼 양쪽에서 다 보인다 */}
              {participantIds.length > 0 && (
                <span className="flex -space-x-1.5">
                  {participantIds.map(uid => {
                    const m = members.find(mm => mm.user_id === uid);
                    return (
                      <Avatar
                        key={uid}
                        name={m?.display_name ?? '?'}
                        color={m?.avatar_color}
                        imageUrl={m?.avatar_url}
                        seed={uid}
                        size="sm"
                        className="size-4 border border-surface text-[8px]"
                      />
                    );
                  })}
                </span>
              )}
            </div>
          )}
        </button>

        {/* 소프트 삭제 — 확인 창 없이 바로 치우고, 복구는 DB에 남은 deleted_at으로 한다 */}
        {canRemove && (
          <button
            type="button"
            onClick={() => remove.mutate(todo)}
            disabled={busy}
            aria-label={t('card.deleteAria')}
            className="relative shrink-0 py-2 pl-2.5 text-ink-faint transition-[color,transform] after:absolute after:inset-y-0 after:left-0 after:-right-3.5 active:scale-90 pointer-fine:hover:text-danger"
          >
            <span className="grid size-5 place-items-center">
              <svg
                viewBox="0 0 16 16"
                className="size-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m4 4 8 8M12 4l-8 8" strokeLinecap="round" />
              </svg>
            </span>
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            {/*
              편집/메모 상태(editing 등)는 여기 안에서만 산다 — open이 false가 되면 이
              서브트리 자체가 통째로 언마운트되니 다음에 다시 펼칠 때 상태가 저절로
              초기화된다. 부모에서 effect로 리셋하는 것보다 이 편이 더 단순하고 확실하다.
            */}
            <TodoCardOpenContent
              todo={todo}
              currentUserId={currentUserId}
              canRemove={canRemove}
              isMine={isMine}
              done={done}
              members={members}
              locale={locale}
              onTyping={onTyping}
              noteTypers={noteTypers}
              participantIds={participantIds}
              onGive={() => onGive(todo)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );

  // 순서 바꾸기 대상이면 Reorder.Item으로 감싼다 — 손잡이(제목 칸)의 꾹 누르기가
  // dragControls로 이 항목의 드래그를 연다. 완료 항목·대시보드에서는 평범한 motion.li다.
  if (draggable) {
    return (
      <Reorder.Item
        ref={cardRef}
        value={todo.id}
        layout
        dragListener={false}
        dragControls={dragControls}
        onDragStart={() => setIsDragging(true)}
        onDragEnd={() => {
          setIsDragging(false);
          onReorderCommit?.();
        }}
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.16 }}
        className={cardClassName}
      >
        {cardBody}
      </Reorder.Item>
    );
  }

  return (
    <motion.li
      ref={cardRef}
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.16 }}
      className={cardClassName}
    >
      {cardBody}
    </motion.li>
  );
}

function TodoCardOpenContent({
  todo,
  currentUserId,
  canRemove,
  isMine,
  done,
  members,
  locale,
  onTyping,
  noteTypers,
  participantIds,
  onGive,
}: {
  todo: Todo;
  currentUserId: string;
  canRemove: boolean;
  isMine: boolean;
  done: boolean;
  members: MemberSummary[];
  locale: Locale;
  onTyping: (todoId: string, field: 'title' | 'note') => void;
  noteTypers: TypingUser[];
  participantIds: string[];
  onGive: () => void;
}) {
  const t = useTranslations('board');
  const tCommon = useTranslations('common');
  const { edit, addNote, editNote, deleteNote, join, leave } = useTodoMutations(todo.org_id);
  const isParticipant = participantIds.includes(currentUserId);

  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(todo.title);
  const [dueOpen, setDueOpen] = useState(false);
  // 편집을 시작한 순간의 제목. "안 바뀜" 판정의 기준이 된다.
  const editBase = useRef(todo.title);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const noteCount = todo.notes?.length ?? 0;
  const typingText = (users: TypingUser[]) =>
    t('card.typingIndicator', { name: users.map(u => u.displayName).join(', ') });

  function startEditing() {
    setDraftTitle(todo.title);
    editBase.current = todo.title;
    setDueOpen(false);
    setEditing(true);
  }

  function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    const title = draftTitle.trim();
    if (!title) return;
    setEditing(false);

    // 기준은 편집을 시작한 순간의 값이다. 지금의 todo.title과 비교하면,
    // 편집하는 동안 남이 고친 내용이 "내가 바꾼 것"으로 오인돼 그대로 덮어써진다.
    if (title === editBase.current) return;
    edit.mutate({ todo, title });
  }

  /*
    마감은 편집 폼을 거치지 않는다 — 고르는 순간 저장한다(내 설정 화면과 같은 즉시 저장).
    예전엔 「수정」 → 날짜 알약 → 날짜 → 「저장」 네 번을 눌러야 했고, 제목은 그대로인데
    폼이 열려 있어서 "뭘 저장하는 거지"가 됐다. 지금은 알약 → 날짜, 두 번이다.
    낙관적으로 반영되고 실패하면 되돌려진다(useTodoMutations).
  */
  function changeDue(next: string | null) {
    if (next === todo.due_date) return;
    edit.mutate({ todo, dueDate: next });
  }

  function submitNote(e: React.FormEvent) {
    e.preventDefault();
    const content = note.trim();
    if (!content) return;
    setNote('');
    // 저장에 실패하면 적은 메모를 돌려준다. 그 사이 새로 적기 시작했으면 덮지 않는다
    addNote
      .mutateAsync({ todoId: todo.id, content, authorId: currentUserId })
      .catch(() => setNote(current => current || content));
  }

  function startEditingNote(noteId: string, content: string) {
    // 아직 서버 id를 못 받은 메모(낙관적으로 그린 것)는 고칠 대상이 없다 — 곧 진짜 행으로 바뀐다
    if (isPendingNote(noteId)) return;
    setEditingNoteId(noteId);
    setNoteDraft(content);
  }

  function submitNoteEdit(e: React.FormEvent) {
    e.preventDefault();
    const content = noteDraft.trim();
    if (!content || !editingNoteId) return;
    editNote.mutate({ todoId: todo.id, noteId: editingNoteId, content });
    setEditingNoteId(null);
  }

  return (
    /*
      overflow-x-hidden — 안전망이다. Input의 포커스 링은 ring-inset으로 이미 안쪽으로
      그리지만, DuePicker의 -mx-3 bleed처럼 폭을 계산해서 맞추는 요소가 하나라도 반 픽셀
      어긋나면 카드/컬럼이 가로로 넘친다. 여기서 한 번 잘라 두면 그런 계산 오차가 있어도
      바깥으로 새지 않는다.
    */
    <div className="mt-3 overflow-x-hidden border-t border-hairline pt-3">
      {editing ? (
        <form onSubmit={submitEdit} className="flex flex-col gap-2">
          <Input
            value={draftTitle}
            onChange={e => {
              setDraftTitle(e.target.value);
              onTyping(todo.id, 'title');
            }}
            onKeyDown={e => {
              if (e.key === 'Escape') setEditing(false);
            }}
            maxLength={500}
            enterKeyHint="done"
            autoFocus
            onFocus={caretToEnd}
            className="h-10 w-full sm:h-9"
          />
          <div className="flex gap-1.5">
            {/* 저장이 주 동작이다 — 남은 폭을 저장이 갖고, 취소는 글자만큼만 */}
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              {tCommon('cancel')}
            </Button>
            <Button type="submit" className="flex-1" disabled={!draftTitle.trim()}>
              {tCommon('save')}
            </Button>
          </div>
        </form>
      ) : (
        <>
          {noteCount > 0 && (
            <ul className="mb-2.5 flex flex-col gap-2">
              {todo.notes!.map(n => {
                const mine = n.author_id === currentUserId;
                if (editingNoteId === n.id) {
                  return (
                    <li key={n.id} className="rounded-lg bg-canvas-soft px-2.5 py-2">
                      <form onSubmit={submitNoteEdit} className="flex flex-col gap-1.5">
                        <Input
                          value={noteDraft}
                          onChange={e => setNoteDraft(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Escape') setEditingNoteId(null);
                          }}
                          maxLength={1000}
                          enterKeyHint="done"
                          autoFocus
                          onFocus={caretToEnd}
                          className="h-9 w-full text-caption"
                        />
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingNoteId(null)}
                          >
                            {tCommon('cancel')}
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            className="flex-1"
                            disabled={!noteDraft.trim()}
                          >
                            {tCommon('save')}
                          </Button>
                        </div>
                      </form>
                    </li>
                  );
                }
                return (
                  <li key={n.id} className="rounded-lg bg-canvas-soft px-2.5 py-2">
                    <div className="flex items-start gap-1.5">
                      {/*
                        메모 안의 URL·전화번호를 누르면 바로 열리게 하는데(Linkify), <a>는
                        <button> 안에 넣을 수 없는 요소다(중첩 인터랙티브 콘텐츠) — div에
                        role="button"을 얹어 같은 탭-편집 동작을 유지하면서 실제 링크를
                        올바르게 중첩한다. mine이 아니면 편집 진입 자체가 없으니 역할을 안 준다.
                      */}
                      <div
                        role={mine ? 'button' : undefined}
                        tabIndex={mine ? 0 : undefined}
                        onClick={() => mine && startEditingNote(n.id, n.content)}
                        onKeyDown={e => {
                          if (mine && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            startEditingNote(n.id, n.content);
                          }
                        }}
                        className={cn(
                          '-my-1 block min-w-0 flex-1 py-1 text-left text-caption break-words text-ink-secondary',
                          mine && 'pointer-fine:hover:text-ink'
                        )}
                      >
                        <Linkify text={n.content} />
                      </div>
                      {mine && (
                        <button
                          type="button"
                          onClick={() => !isPendingNote(n.id) && deleteNote.mutate({ todoId: todo.id, noteId: n.id })}
                          disabled={deleteNote.isPending}
                          aria-label={t('card.deleteNoteAria')}
                          className="relative -my-1 shrink-0 p-2 text-ink-faint transition-colors after:absolute after:-inset-1 active:scale-90 pointer-fine:hover:text-danger"
                        >
                          <svg
                            viewBox="0 0 16 16"
                            className="size-3"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="m4 4 8 8M12 4l-8 8" strokeLinecap="round" />
                          </svg>
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                      <Avatar
                        name={n.author_name ?? '?'}
                        color={n.author_color}
                        imageUrl={n.author_avatar_url}
                        seed={n.author_id}
                        size="sm"
                        className="size-4 text-[9px]"
                      />
                      {/*
                        날짜만 있으면 같은 날 쌓인 메모의 순서를 알 수 없다 —
                        "오늘"에 KST 24시간 시각을 붙여 몇 시에 남긴 말인지 드러낸다.
                      */}
                      {n.author_name ?? t('unknown')} · {formatRelativeDay(n.created_at, locale)}{' '}
                      {formatKSTTime(n.created_at)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          {noteTypers.length > 0 && (
            <p className="mb-1.5 text-caption text-ink-muted">{typingText(noteTypers)}</p>
          )}

          {/*
            Input은 w-full이라 min-w-0이 없으면 flex 안에서 줄어들지 못하고
            전송 버튼을 카드 밖으로 밀어낸다.
          */}
          <form onSubmit={submitNote} className="flex items-center gap-1.5">
            <Input
              value={note}
              onChange={e => {
                setNote(e.target.value);
                onTyping(todo.id, 'note');
              }}
              placeholder={t('card.notePlaceholder')}
              maxLength={1000}
              enterKeyHint="send"
              className="h-10 min-w-0 flex-1"
            />
            <button
              type="submit"
              aria-label={t('card.noteSubmitAria')}
              disabled={!note.trim()}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-[opacity,transform] active:scale-90 disabled:opacity-30"
            >
              <svg
                viewBox="0 0 20 20"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M4 10h11M10.5 5 15.5 10l-5 5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </form>

          {/*
            동작 버튼은 전부 여기, 메모 아래에 모은다.
            펼친 카드에서 실제로 자주 하는 일은 메모 한 줄이라 그게 먼저 와야 하고,
            "수정"만 맨 위에 따로 떠 있으면 내 할 일과 남의 할 일에서 버튼이 있는 자리가
            달라진다 — 어느 카드를 펼치든 같은 자리에 같은 것이 있어야 한다.

            대신 처리는 여기 없다. 체크박스가 그 일을 한다(남의 할 일을 체크하면
            toggleDone이 onHandoff로 넘긴다) — 같은 동작을 두 군데 두지 않는다.
          */}
          {(canRemove || (!isMine && !done)) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {/*
                마감 알약이 동작 줄의 맨 앞이다 — 지금 값을 보여 주는 것이 곧 고치는 버튼이다.
                루트를 contents로 풀어 알약은 버튼들과 한 줄에 서고, 레일은 basis-full로
                다음 줄 전체를 쓴다(버튼 하나 폭에 갇히지 않게).
              */}
              {canRemove && !done && (
                <DuePill
                  value={todo.due_date}
                  onChange={changeDue}
                  open={dueOpen}
                  onOpenChange={setDueOpen}
                  className="contents"
                  buttonClassName="h-10 px-3.5 text-[13px] sm:h-8 sm:px-3"
                  railClassName="basis-full"
                />
              )}
              {canRemove && (
                <Button size="sm" variant="outline" onClick={startEditing}>
                  {t('card.edit')}
                </Button>
              )}
              {/*
                넘기기 — 지울 수 있는 사람(주인 · 만든 사람 · 방장)만. 끝낸 일은 넘기지 않는다.
                팀원이 나 하나면 받을 사람이 없으니 버튼도 없다.
              */}
              {canRemove && !done && members.length > 1 && (
                <Button size="sm" variant="outline" onClick={onGive}>
                  {t('card.give')}
                </Button>
              )}
              {!isMine && !done && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    isParticipant
                      ? leave.mutate({ todoId: todo.id, userId: currentUserId })
                      : join.mutate({ todoId: todo.id, userId: currentUserId })
                  }
                  disabled={join.isPending || leave.isPending}
                >
                  {isParticipant ? t('card.leaveTogether') : t('card.joinTogether')}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 배지 안에 들어가는 아주 작은 아바타 — 이름만으로는 누구인지 한 박자 늦게 읽힌다 */
function PersonDot({ member, fallbackId }: { member?: MemberSummary; fallbackId: string }) {
  return (
    <Avatar
      name={member?.display_name ?? '?'}
      color={member?.avatar_color}
      imageUrl={member?.avatar_url}
      seed={fallbackId}
      size="sm"
      className="size-3.5 text-[8px]"
    />
  );
}
