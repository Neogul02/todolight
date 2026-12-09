import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { LEGAL_UPDATED, type LegalDoc } from '@/lib/legal';
import { LOCALES, isValidLocale, type Locale } from '@/lib/locales';
import { cn } from '@/lib/utils';

/**
 * 약관 문서 한 장.
 *
 * **로그인 없이 열려야 한다.** App Store 심사자는 계정을 만들기 전에 개인정보 처리방침
 * URL을 열어 본다 — `/legal/*`는 `proxy.ts`의 `PROTECTED_PREFIXES`에 넣지 않는다.
 *
 * 글이라 폭을 좁게 잡는다(`max-w-[680px]`). 한 줄이 너무 길면 다음 줄 첫머리를 놓친다.
 *
 * **언어를 페이지 안에서 고를 수 있다**(`?lang=ko|en|ja|zh`). 기본은 지금 언어지만, 약관은
 * 다른 언어 원문과 맞춰 보는 글이고 iOS 앱에서 열면 Safari의 언어로 떨어진다 — 앱은 링크에
 * 앱 언어를 실어 보낸다. 쿠키는 건드리지 않는다: 문서만 바꿔 보는 것이지 앱 언어를 바꾸는 게 아니다.
 */
export default async function LegalPage({
  doc,
  titleKey,
  path,
  lang,
}: {
  doc: LegalDoc;
  titleKey: string;
  path: string;
  lang?: string | string[];
}) {
  const requested = Array.isArray(lang) ? lang[0] : lang;
  const locale: Locale = isValidLocale(requested) ? requested : ((await getLocale()) as Locale);
  const t = await getTranslations({ locale, namespace: 'legal' });
  const tLang = await getTranslations({ locale, namespace: 'me.language' });
  const sections = doc[locale] ?? doc.ko;

  return (
    <main lang={locale} className="mx-auto flex min-h-dvh w-full max-w-[680px] flex-col px-5 pt-safe pb-safe sm:px-6">
      <header className="flex h-14 items-center">
        <Link
          href="/"
          className="-ml-2 rounded-lg px-2 py-2 text-[15px] font-medium text-ink-muted transition-colors active:bg-canvas-soft sm:text-[14px] pointer-fine:hover:text-ink"
        >
          ‹ {t('backHome')}
        </Link>
      </header>

      {/* 언어 이름은 늘 그 언어로 적는다 — 읽을 수 없는 언어로 적힌 버튼은 찾을 수 없다 */}
      <nav aria-label="Language" className="mt-4 flex flex-wrap gap-1.5">
        {LOCALES.map(l => (
          <Link
            key={l}
            href={`${path}?lang=${l}`}
            replace
            scroll={false}
            lang={l}
            aria-current={l === locale ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors',
              l === locale
                ? 'border-accent bg-accent-soft text-ink'
                : 'border-hairline text-ink-muted active:bg-canvas-soft'
            )}
          >
            {tLang(l)}
          </Link>
        ))}
      </nav>

      <h1 className="mt-6 text-heading-1 text-ink">{t(titleKey)}</h1>
      <p className="mt-1.5 text-caption text-ink-faint">
        {t('lastUpdated', { date: LEGAL_UPDATED })}
      </p>

      <div className="mt-8 flex flex-col gap-7 pb-16">
        {sections.map(section => (
          <section key={section.heading}>
            <h2 className="text-title text-ink">{section.heading}</h2>
            <div className="mt-2 flex flex-col gap-2">
              {section.body.map(paragraph => (
                <p key={paragraph} className="text-body-sm leading-relaxed text-ink-secondary">
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
