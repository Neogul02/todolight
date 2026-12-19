'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { updateMyProfile } from '@/app/actions/profile';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/ui';
import { HandleInput } from '@/components/HandleInput';
import { normalizeHandle } from '@/lib/handle';
import { showMsg } from '@/lib/toast';

/**
 * 「아이디 정하기」 — iOS `HandleSheet`와 같은 시트.
 *
 * 아이디가 없는 사람에게 로그인 뒤 한 번 띄운다(AppShell). 아이디 칸이 생기기 전에 가입한
 * 사람과, 가입할 때 고른 아이디를 그새 누가 가져가 비워진 사람이 여기로 온다.
 * 「나중에」로 닫을 수 있다 — 아이디 없이도 이메일 초대는 그대로 받는다.
 */
export function HandleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('handleSheet');
  const tLogin = useTranslations('auth.login');
  const queryClient = useQueryClient();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = normalizeHandle(value) !== null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    const res = await updateMyProfile({ handle: value });
    setBusy(false);
    if (!res.success) {
      showMsg(res.error, 'error');
      return;
    }
    queryClient.setQueryData(['my-profile'], res.data);
    showMsg(t('saved'), 'success');
    onClose();
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={t('titleNew')}>
      <p className="px-1 text-caption text-ink-muted">{t('body')}</p>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
        <HandleInput value={value} onChange={setValue} placeholder={tLogin('handlePlaceholder')} />
        <Button type="submit" size="lg" disabled={!valid || busy}>
          {t('save')}
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={onClose}>
          {t('later')}
        </Button>
      </form>
    </BottomSheet>
  );
}
