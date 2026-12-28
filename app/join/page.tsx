import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui';
import { CodeForm } from './CodeForm';
import { JoinFrame } from './JoinFrame';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('join');
  return { title: t('codeTitle') };
}

/** 초대 코드를 손으로 넣는 자리 */
export default async function JoinCodePage() {
  const t = await getTranslations('join');
  return (
    <JoinFrame>
      <Card className="w-full max-w-[400px] p-6 sm:p-7">
        <h1 className="text-heading-2 text-ink">{t('codeTitle')}</h1>
        <p className="mt-1 text-body-sm text-ink-muted">{t('codeHint')}</p>
        <CodeForm />
      </Card>
    </JoinFrame>
  );
}
