import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { PRIVACY } from '@/lib/legal';
import { isValidLocale } from '@/lib/locales';
import LegalPage from '../LegalPage';

type Props = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { lang } = await searchParams;
  const l = Array.isArray(lang) ? lang[0] : lang;
  const locale = isValidLocale(l) ? l : await getLocale();
  const t = await getTranslations({ locale, namespace: 'legal' });
  return { title: t('privacy.title') };
}

export default async function PrivacyPage({ searchParams }: Props) {
  const { lang } = await searchParams;
  return <LegalPage doc={PRIVACY} titleKey="privacy.title" path="/legal/privacy" lang={lang} />;
}
