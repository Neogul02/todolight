'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createInviteLink, fetchInviteLink, revokeInviteLink } from '@/app/actions/invite-links';
import { Button } from '@/components/ui';
import { formatInviteCode } from '@/lib/invite-code';
import type { Locale } from '@/lib/locales';
import { showMsg } from '@/lib/toast';
import { formatDueDay, kstDate } from '@/lib/utils';

/**
 * 초대 링크 — 받은 사람이 누르면(또는 코드를 치면) 바로 조직에 들어온다.
 *
 * 만들기와 보내기를 나눈 이유: `navigator.share`는 손가락이 닿은 직후에만 열린다(iOS Safari).
 * 서버에서 링크를 받아 온 뒤에 부르면 그 순간이 지나 있을 수 있다.
 */
export function InviteLink({ orgId, orgName }: { orgId: string; orgName: string }) {
  const t = useTranslations('team');
  const tToast = useTranslations('toast');
  const locale = useLocale() as Locale;
  const queryClient = useQueryClient();
  const key = ['invite-link', orgId];

  const link = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await fetchInviteLink(orgId);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
  });

  const create = useMutation({
    mutationFn: async (renew: boolean) => {
      const res = await createInviteLink(orgId, renew);
      if (!res.success) throw new Error(res.error);
      return { link: res.data, renew };
    },
    onSuccess: data => {
      queryClient.setQueryData(key, data.link);
      if (data.renew) showMsg(tToast('inviteLinkRenewed'), 'success');
    },
    onError: (e: Error) => showMsg(e.message, 'error'),
  });

  const revoke = useMutation({
    mutationFn: async () => {
      const res = await revokeInviteLink(orgId);
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: () => {
      queryClient.setQueryData(key, null);
      showMsg(tToast('inviteLinkRevoked'), 'success');
    },
    onError: (e: Error) => showMsg(e.message, 'error'),
  });

  if (link.isPending) {
    return <div className="mt-3 h-12 rounded-2xl bg-canvas-soft animate-pulse-soft" />;
  }

  if (!link.data) {
    return (
      <Button
        className="mt-3 w-full"
        onClick={() => create.mutate(false)}
        disabled={create.isPending || link.isError}
      >
        {t('inviteLinkCreate')}
      </Button>
    );
  }

  const { code, expires_at } = link.data;
  const url = `${window.location.origin}/join/${code}`;
  const canShare = typeof navigator.share === 'function';
  const busy = create.isPending || revoke.isPending;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      showMsg(tToast('inviteLinkCopied'), 'success');
    } catch {
      showMsg(tToast('inviteCopyFailed'), 'error');
    }
  }

  async function share() {
    try {
      await navigator.share({
        text: t('inviteLinkMessage', { org: orgName, url, code: formatInviteCode(code) }),
      });
    } catch (err) {
      // 공유 시트를 사용자가 닫은 것은 실패가 아니다
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await copy();
    }
  }

  return (
    <div className="mt-3 rounded-2xl bg-canvas-soft p-4">
      <div className="flex items-baseline justify-between gap-3">
        {/* 읽어 주거나 받아 적는 코드라 크게, 글자 폭을 맞춰 적는다. 복사할 수 있어야 한다 */}
        <span className="select-text font-mono text-[22px] font-semibold tracking-wider text-ink">
          {formatInviteCode(code)}
        </span>
        <span className="shrink-0 text-caption text-ink-muted">
          {t('inviteLinkExpires', { when: formatDueDay(kstDate(expires_at), locale) })}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        {canShare && (
          <Button className="flex-1" onClick={share}>
            {t('inviteLinkShare')}
          </Button>
        )}
        <Button className="flex-1" variant={canShare ? 'outline' : 'solid'} onClick={copy}>
          {t('inviteLinkCopy')}
        </Button>
      </div>
      <div className="mt-1.5 flex justify-center gap-1">
        <Button size="sm" variant="ghost" onClick={() => create.mutate(true)} disabled={busy}>
          {t('inviteLinkRenew')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => revoke.mutate()} disabled={busy}>
          {t('inviteLinkRevoke')}
        </Button>
      </div>
    </div>
  );
}
