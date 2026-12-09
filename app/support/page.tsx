import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { SUPPORT } from '@/lib/legal';
import { isValidLocale } from '@/lib/locales';
import LegalPage from '../legal/LegalPage';

/**
 * App Store Connect의 **지원 URL**. 연락처가 보이는 웹 페이지여야 하고(mailto 불가),
 * 약관처럼 **로그인 없이** 열려야 한다 — `proxy.ts`의 보호 목록에 넣지 않는다.
 */
type Props = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { lang } = await searchParams;
  const l = Array.isArray(lang) ? lang[0] : lang;
  const locale = isValidLocale(l) ? l : await getLocale();
  const t = await getTranslations({ locale, namespace: 'legal' });
  return { title: t('support.title') };
}

export default async function SupportPage({ searchParams }: Props) {
  const { lang } = await searchParams;
  return <LegalPage doc={SUPPORT} titleKey="support.title" path="/support" lang={lang} />;
}
