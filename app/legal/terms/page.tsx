import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { TERMS } from '@/lib/legal';
import { isValidLocale } from '@/lib/locales';
import LegalPage from '../LegalPage';

type Props = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { lang } = await searchParams;
  const l = Array.isArray(lang) ? lang[0] : lang;
  const locale = isValidLocale(l) ? l : await getLocale();
  const t = await getTranslations({ locale, namespace: 'legal' });
  return { title: t('terms.title') };
}

export default async function TermsPage({ searchParams }: Props) {
  const { lang } = await searchParams;
  return <LegalPage doc={TERMS} titleKey="terms.title" path="/legal/terms" lang={lang} />;
}
