'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { joinByCode } from '@/app/actions/invite-links';
import { Button } from '@/components/ui';
import { setStoredActiveOrg } from '@/hooks/useActiveOrg';
import { clearBoardCache } from '@/lib/board-cache';
import { showMsg } from '@/lib/toast';

export function JoinButton({ code, alreadyMember }: { code: string; alreadyMember: boolean }) {
  const t = useTranslations('join');
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    const res = await joinByCode(code);
    if (!res.success) {
      setBusy(false);
      showMsg(res.error, 'error');
      return;
    }
    /*
      들어간 조직의 보드로 바로 간다. 이 브라우저에 남은 보드 캐시는 옛 조직 것이라 지우고,
      로그인 직후와 같은 이유로 문서를 새로 연다(조직 목록을 서버에서 다시 받는다).
      busy는 풀지 않는다 — 새 문서가 뜨기 전에 한 번 더 눌리지 않게.
    */
    setStoredActiveOrg(res.data.orgId);
    clearBoardCache();
    window.location.assign('/board');
  }

  return (
    <Button size="lg" className="mt-6 w-full" onClick={join} disabled={busy}>
      {alreadyMember ? t('openBoard') : t('join')}
    </Button>
  );
}
