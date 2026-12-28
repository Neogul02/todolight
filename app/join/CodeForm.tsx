'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button, Input } from '@/components/ui';
import { normalizeInviteCode } from '@/lib/invite-code';

/** 코드를 치거나 링크를 통째로 붙여넣는다. 어느 조직인지는 다음 화면이 보여 준다 */
export function CodeForm() {
  const router = useRouter();
  const t = useTranslations('join');
  const [value, setValue] = useState('');
  const code = normalizeInviteCode(value);

  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (code) router.push(`/join/${code}`);
      }}
      className="mt-5 flex flex-col gap-3"
    >
      <Input
        value={value}
        onChange={e => setValue(e.target.value)}
        placeholder="ABCD-2345"
        aria-label={t('codeTitle')}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
        autoFocus
      />
      <Button type="submit" size="lg" disabled={!code}>
        {t('next')}
      </Button>
    </form>
  );
}
