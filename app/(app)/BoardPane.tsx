'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useBoardRealtime, useOrgMembers, useOrgPresence } from '@/hooks/useOrgBoard';
import { useOutbox } from '@/hooks/useOutbox';
import { useOrderedMembers } from '@/hooks/useMemberOrder';
import { Button, Card } from '@/components/ui';
import type { Todo } from '@/types/db';
import { useApp } from './OrgContext';
import { BoardSkeleton } from './board/BoardSkeleton';
import BoardClient from './board/BoardClient';
import HandoffModal from './board/HandoffModal';
import GiveSheet from './board/GiveSheet';

/**
 * `/board`의 본문 — 보드 하나와, 조직 단위로 하나만 있어야 하는 것들.
 *
 * 예전엔 보드 · 달력 · 가계부 세 패널을 한 트랙에 세워 좌우로 밀었다(ViewPager).
 * 2026-12-18에 달력·가계부를 없애고 할 일에 집중하기로 하면서 트랙도 걷어 냈다.
 * 조직 하나에 한 번만 열어야 하는 구독(실시간·접속자)과 시트(대신 처리·넘기기)는
 * 그대로 여기 산다 — BoardClient 안에 두면 시트가 카드 클릭 바깥 판정에 걸린다(GiveSheet 주석).
 */
export default function BoardPane() {
  const { activeOrgId, userId, profile, orgs, orgsStatus, retryOrgs, openMenu, pendingInvites } = useApp();
  const t = useTranslations('board');

  /*
    조직 단위로 하나만 있어야 하는 구독은 여기서 연다.
    BoardClient는 조직이 바뀌면 다시 그려지므로, 채널은 그보다 바깥인 여기서 붙잡는다.
  */
  useBoardRealtime(activeOrgId);
  useOrgPresence(activeOrgId, userId);
  const { online, waiting } = useOutbox(userId);
  // 시트에 "누구 대신"을 적어야 해서 여기서도 멤버가 필요하다 — 쿼리 키가 같아 요청은 한 번이다
  const members = useOrgMembers(activeOrgId);
  const orderedMembers = useOrderedMembers(members.data, activeOrgId, userId, profile);

  /*
    대신 처리 시트. 카드 안에 그리면 body로 포털된 시트 안의 클릭이 카드 입장에선 바깥
    클릭이라 카드가 접히며 시트까지 언마운트된다 — 그래서 여기서 그린다.
  */
  const [handoff, setHandoff] = useState<Todo | null>(null);
  // 넘기기 시트도 같은 이유로 여기서 그린다(GiveSheet 주석 참고)
  const [giving, setGiving] = useState<Todo | null>(null);

  /*
    조직 목록을 아직 못 불러왔다 — AppShellSkeleton과 같은 스켈레톤을 재사용한다.
    이 상태를 빼먹으면 첫 렌더나 포커스 복귀 재조회 도중 `orgs`가 잠깐 비어 있는 걸
    "조직이 없다"로 오인해서 진짜 조직이 있는 사람한테도 그 화면이 번쩍인다.
  */
  if (orgsStatus === 'pending') {
    return (
      <div className="min-h-0 flex-1">
        <BoardSkeleton />
      </div>
    );
  }

  /*
    포커스 복귀 재조회를 포함해 조회 자체가 실패한 경우 — 오래 백그라운드에 뒀다 돌아왔을 때
    콜드 스타트·일시적 네트워크 장애로 흔히 난다. "조직이 없다"로 떨어뜨리지 않고 다시 시도
    버튼을 준다 — 예전엔 이 구분이 없어서 앱을 아예 껐다 켜야만 벗어날 수 있었다.
  */
  if (orgsStatus === 'error') {
    return (
      <main className="mx-auto flex max-w-[520px] flex-col items-center px-6 py-16 pb-tabbar text-center">
        <Card className="w-full p-6">
          <h1 className="text-heading-1 text-ink">{t('orgLoadErrorTitle')}</h1>
          <p className="mt-2 text-body-sm text-ink-muted">{t('orgLoadErrorDescription')}</p>
          <Button className="mt-5 w-full" onClick={retryOrgs}>
            {t('retry')}
          </Button>
        </Card>
      </main>
    );
  }

  /*
    조직이 하나도 없으면 보드가 빈 화면이다 — 대신 할 일을 알려 준다.
  */
  if (orgs.length === 0) {
    // 초대가 와 있으면 그게 할 일이다 — 초대받고 막 가입한 사람이 새 조직을 만드는 길로 새지 않게
    // 강조를 뒤집는다. 수락은 아바타 메뉴(초대를 받는 단 하나의 자리)에서 한다.
    const invited = pendingInvites > 0;
    const primary =
      'flex h-13 items-center justify-center gap-1.5 rounded-full bg-accent px-6 text-[16px] font-semibold text-accent-ink shadow-level-1 transition-transform active:scale-[0.97] sm:h-12 sm:text-[15px]';
    const secondary =
      'flex h-13 items-center justify-center gap-1.5 rounded-full bg-accent-soft px-6 text-[16px] font-medium text-ink transition-transform active:scale-[0.97] sm:h-12 sm:text-[15px]';
    const invitesButton = (
      <button
        key="invites"
        type="button"
        onClick={openMenu}
        className={primary}
      >
        {t('openInvites', { count: pendingInvites })}
      </button>
    );
    // 와 있는 초대가 없으면 코드로 들어오는 길을 준다 — 링크를 받고 앱부터 연 사람이 여기 선다
    const codeLink = (
      <Link key="code" href="/join" className={secondary}>
        {t('enterInviteCode')}
      </Link>
    );
    const createLink = (
      <Link key="create" href="/orgs/new" className={invited ? secondary : primary}>
        {t('createOrg')}
      </Link>
    );
    return (
      <main className="mx-auto flex max-w-[520px] flex-col items-center px-6 py-16 pb-tabbar text-center">
        <h1 className="text-heading-1 text-ink">{invited ? t('invitedTitle') : t('noOrgTitle')}</h1>
        <div className="mt-7 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {invited ? [invitesButton, createLink] : [createLink, codeLink]}
        </div>
      </main>
    );
  }

  return (
    <div className="app-viewport relative flex flex-col overflow-hidden">
      {/* 폰 보드에는 머리줄이 없다 — 화면 읽기로 들어온 사람에게 어느 조직인지 알려 준다 */}
      <h1 className="sr-only">{orgs.find(o => o.id === activeOrgId)?.name}</h1>
      {/* 지금 보는 게 마지막 상태라는 것, 적어 둔 것이 몇 개인지 한 줄로 — iOS 오프라인 띠와 같다 */}
      <div role="status" className="flex shrink-0 justify-center">
        {!online && (
          <p className="mt-2 flex h-7 items-center rounded-full bg-warning-soft px-3 text-[12px] font-medium text-warning">
            {waiting > 0 ? t('offlineWaiting', { count: waiting }) : t('offline')}
          </p>
        )}
      </div>
      <section className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain">
        <BoardClient onHandoff={setHandoff} onGive={setGiving} />
      </section>

      {handoff && (
        <HandoffModal
          todo={handoff}
          ownerName={
            members.data?.find(m => m.user_id === handoff.owner_id)?.display_name ?? t('teammate')
          }
          onClose={() => setHandoff(null)}
          currentUserId={userId}
        />
      )}

      {giving && (
        <GiveSheet
          todo={giving}
          members={orderedMembers}
          currentUserId={userId}
          onClose={() => setGiving(null)}
        />
      )}
    </div>
  );
}
