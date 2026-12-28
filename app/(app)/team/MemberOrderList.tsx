'use client';

import { useMemo, useState, type KeyboardEvent } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { useSaveMemberOrder } from '@/hooks/useMemberOrder';
import { Avatar } from '@/components/Avatar';
import type { MemberSummary } from '@/types/db';

/**
 * 멤버 순서 바꾸기 — 내 화면에만 적용된다. 손잡이를 끌거나 위·아래 화살표로 옮기고,
 * 놓을 때마다 저장한다. 나는 보드에서 늘 맨 앞이라 여기 없다.
 */
export function MemberOrderList({ orgId, others }: { orgId: string; others: MemberSummary[] }) {
  const save = useSaveMemberOrder(orgId);
  const ids = useMemo(() => others.map(m => m.user_id), [others]);
  const byId = useMemo(() => new Map(others.map(m => [m.user_id, m])), [others]);

  // 끄는 동안은 손끝 순서가 화면의 진실이다. 멤버나 저장된 순서가 바뀌면 다시 맞춘다(BoardClient의 칩과 같다)
  const [order, setOrder] = useState(ids);
  const [synced, setSynced] = useState(ids);
  if (ids !== synced) {
    setSynced(ids);
    setOrder(ids);
  }

  function step(id: string, by: -1 | 1) {
    const from = order.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    setOrder(next);
    save.mutate(next);
  }

  return (
    <Reorder.Group axis="y" values={order} onReorder={setOrder} className="mt-3 flex flex-col">
      {order.map(id => {
        const m = byId.get(id);
        return (
          m && (
            <Row
              key={id}
              member={m}
              onStep={by => step(id, by)}
              onDrop={() => order.some((v, i) => v !== ids[i]) && save.mutate(order)}
            />
          )
        );
      })}
    </Reorder.Group>
  );
}

function Row({
  member,
  onStep,
  onDrop,
}: {
  member: MemberSummary;
  onStep: (by: -1 | 1) => void;
  onDrop: () => void;
}) {
  const t = useTranslations('team');
  const controls = useDragControls();

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    onStep(e.key === 'ArrowUp' ? -1 : 1);
  }

  return (
    <Reorder.Item
      value={member.user_id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="relative flex items-center gap-2.5 rounded-2xl bg-surface pl-1 no-select"
    >
      <Avatar
        name={member.display_name}
        color={member.avatar_color}
        imageUrl={member.avatar_url}
        seed={member.user_id}
      />
      <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink sm:text-[14px]">
        {member.display_name}
      </span>
      {/* 끄는 자리는 손잡이뿐 — 줄 전체로 잡으면 목록을 밀어 스크롤할 수 없다 */}
      <button
        type="button"
        aria-label={t('reorderHandle', { name: member.display_name })}
        onPointerDown={e => controls.start(e)}
        onKeyDown={onKeyDown}
        className="flex h-14 w-12 shrink-0 items-center justify-center text-ink-faint"
        // globals.css의 button 규칙이 레이어 밖이라 touch-none·cursor-grab 클래스를 이긴다
        style={{ touchAction: 'none', cursor: 'grab' }}
      >
        <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
          <path d="M4 7h12M4 13h12" />
        </svg>
      </button>
    </Reorder.Item>
  );
}
