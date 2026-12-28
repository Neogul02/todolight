'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { searchTodos, type TodoSearchHit } from '@/app/actions/todos';
import { useOrgMembers } from '@/hooks/useOrgBoard';
import { useApp } from './OrgContext';
import { useOrderedMembers } from '@/hooks/useMemberOrder';
import { boardKeys } from '@/lib/query-keys';
import { BottomSheet } from '@/components/BottomSheet';
import { Avatar } from '@/components/Avatar';
import { Input } from '@/components/ui';
import { cn, formatRelativeDay } from '@/lib/utils';
import type { Locale } from '@/lib/locales';
import type { MemberSummary } from '@/types/db';

/** 서버가 한 번에 주는 최대 개수(`searchTodos`의 SEARCH_LIMIT)와 같아야 한다 */
const SEARCH_LIMIT = 50;
/** 치는 동안 매 글자마다 서버로 가지 않게 */
const DEBOUNCE_MS = 250;

/**
 * 할 일 검색 — **끝낸 일까지** 제목과 메모에서 찾는다.
 *
 * 보드 캐시를 거르지 않고 서버에 묻는다. 보드는 완료를 주인별 최근 20개만 받아 오므로
 * 캐시만 뒤지면 "예전에 누가 했던 일"이 안 나온다(CLAUDE.md 「보드 조회를 유계로」).
 *
 * 사람 칩으로 좁힐 수 있고, 사람만 고르고 검색어를 비우면 그 사람이 최근에 한 일이 나온다.
 * 결과를 누르면 메모가 펼쳐진다 — "그때 어떻게 했더라"의 답은 대개 메모에 있다.
 */
export function SearchSheet({
  open,
  onClose,
  orgId,
  userId,
}: {
  open: boolean;
  onClose: () => void;
  orgId: string;
  userId: string;
}) {
  const t = useTranslations('search');
  const locale = useLocale() as Locale;
  const { profile } = useApp();
  const members = useOrgMembers(orgId);

  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  // 입력이 멎은 뒤에만 검색어를 확정한다. 한글 조합 중 글자도 여기서 자연히 걸러진다.
  useEffect(() => {
    const id = window.setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [text]);

  const enabled = open && (!!query || !!ownerId);
  const results = useQuery({
    queryKey: boardKeys.search(orgId, query, ownerId),
    enabled,
    queryFn: async (): Promise<TodoSearchHit[]> => {
      const res = await searchTodos({ orgId, query, ownerId });
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    staleTime: 30_000,
    // 검색어를 한 글자 더 치는 동안 목록이 통째로 스켈레톤으로 바뀌면 눈이 따라가지 못한다
    placeholderData: prev => prev,
  });

  // 내가 맨 앞, 나머지는 보드 멤버 순서 그대로
  const list = useOrderedMembers(members.data, orgId, userId, profile);
  const me = list.find(m => m.user_id === userId);
  const others = list.filter(m => m.user_id !== userId);
  const byId = new Map(list.map(m => [m.user_id, m]));
  const nameOf = (id: string) => byId.get(id)?.display_name ?? t('unknown');

  const hits = enabled ? (results.data ?? []) : [];

  return (
    <BottomSheet open={open} onClose={onClose} title={t('title')}>
      <form
        role="search"
        onSubmit={e => {
          e.preventDefault();
          setQuery(text.trim());
        }}
      >
        <Input
          type="search"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={t('placeholder')}
          aria-label={t('placeholder')}
          enterKeyHint="search"
          maxLength={100}
          autoComplete="off"
        />
      </form>

      {/* 사람 필터 — 가로로 밀린다. 다시 누르면 풀린다 */}
      <div className="-mx-5 mt-2.5 flex gap-1.5 overflow-x-auto px-5 pb-1 no-select">
        <PersonChip active={ownerId === null} onClick={() => setOwnerId(null)}>
          {t('all')}
        </PersonChip>
        {[me, ...others]
          .filter((m): m is MemberSummary => !!m)
          .map(m => (
            <PersonChip
              key={m.user_id}
              active={ownerId === m.user_id}
              onClick={() => setOwnerId(ownerId === m.user_id ? null : m.user_id)}
            >
              <Avatar
                name={m.display_name}
                color={m.avatar_color}
                imageUrl={m.avatar_url}
                seed={m.user_id}
                size="sm"
                className="-ml-1.5"
              />
              {m.user_id === userId ? t('me') : m.display_name}
            </PersonChip>
          ))}
      </div>

      <div className="mt-3 min-h-[40dvh] sm:min-h-[320px]">
        {!enabled ? (
          <p className="px-1 py-6 text-center text-body-sm text-ink-muted">{t('hint')}</p>
        ) : results.isError ? (
          <p className="px-1 py-6 text-center text-body-sm text-ink-muted">{t('error')}</p>
        ) : results.isPending ? (
          // 스피너 대신 결과와 같은 모양의 스켈레톤(CLAUDE.md 「로딩 표시」)
          <ul className="flex flex-col gap-2" aria-busy>
            {[0, 1, 2, 3].map(i => (
              <li key={i} className="h-[60px] animate-pulse rounded-2xl bg-surface-alt" />
            ))}
          </ul>
        ) : hits.length === 0 ? (
          <p className="px-1 py-6 text-center text-body-sm text-ink-muted">{t('empty')}</p>
        ) : (
          <>
            <ul className={cn('flex flex-col gap-2', results.isPlaceholderData && 'opacity-60')}>
              {hits.map(hit => {
                const isOpen = expanded === hit.id;
                const done = hit.status === 'done';
                const notes = hit.notes ?? [];
                return (
                  <li key={hit.id} className="rounded-2xl bg-surface-alt">
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? null : hit.id)}
                      aria-expanded={isOpen}
                      className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left"
                    >
                      <StatusDot done={done} />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block break-words text-[15px] text-ink sm:text-[14px]',
                            done && 'text-ink-muted'
                          )}
                        >
                          <Highlight text={hit.title} query={query} />
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-ink-faint">
                          <span>{nameOf(hit.owner_id)}</span>
                          <span aria-hidden>·</span>
                          <span>
                            {done && hit.completed_at
                              ? t('done', {
                                  when: formatRelativeDay(hit.completed_at, locale),
                                })
                              : hit.due_date
                                ? t('due', {
                                    when: formatRelativeDay(`${hit.due_date}T00:00:00Z`, locale),
                                  })
                                : t('open')}
                          </span>
                        </span>
                        {/* 메모에서 걸린 경우 — 접혀 있어도 왜 나왔는지 보이게 */}
                        {!isOpen && hit.matched_note && (
                          <span className="mt-1.5 line-clamp-2 block rounded-lg bg-canvas-soft px-2 py-1 text-[13px] text-ink-secondary">
                            <span className="font-medium">
                              {nameOf(hit.matched_note.author_id)}
                            </span>{' '}
                            <Highlight text={hit.matched_note.content} query={query} />
                          </span>
                        )}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="border-t border-hairline px-3 py-2.5">
                        {notes.length === 0 ? (
                          <p className="text-[13px] text-ink-faint">{t('noNotes')}</p>
                        ) : (
                          <ul className="flex flex-col gap-2">
                            {notes.map(n => (
                              <li key={n.id} className="text-[13px]">
                                <p className="text-ink-faint">
                                  {nameOf(n.author_id)} · {formatRelativeDay(n.created_at, locale)}
                                </p>
                                <p className="whitespace-pre-wrap break-words text-ink-secondary">
                                  <Highlight text={n.content} query={query} />
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {hits.length >= SEARCH_LIMIT && (
              <p className="px-1 pt-3 text-center text-[12px] text-ink-faint">
                {t('limitNote', { count: SEARCH_LIMIT })}
              </p>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}

function PersonChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[14px] transition-colors sm:h-8 sm:text-[13px]',
        // 고른 표시는 accent 테두리 + 옅은 판 — surface-alt만으로는 어두운 테마에서 안 보인다
        active
          ? 'border-accent bg-accent-soft text-ink'
          : 'border-hairline bg-surface text-ink-secondary'
      )}
    >
      {children}
    </button>
  );
}

function StatusDot({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px]',
        done ? 'border-accent bg-accent text-accent-ink' : 'border-hairline-strong'
      )}
    >
      {done && (
        <svg
          viewBox="0 0 16 16"
          className="size-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
        >
          <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** 검색어와 같은 부분을 칠한다(대소문자 무시, 서버의 ilike와 같은 기준) */
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = query.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(needle);
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-sm bg-accent-soft text-ink">
        {text.slice(at, at + needle.length)}
      </mark>
    );
    from = at + needle.length;
    at = lower.indexOf(needle, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
}
