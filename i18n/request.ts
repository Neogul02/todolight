import { getRequestConfig } from 'next-intl/server';
import { isValidLocale } from '@/lib/locales';
import { getRequestLocale } from '@/lib/server-i18n';

export default getRequestConfig(async ({ locale: explicit }) => {
  // `getTranslations({ locale })`처럼 언어를 직접 넘긴 호출은 그 언어로 — 약관 `?lang=`이 쓴다.
  // 나머지는 요청 언어(쿠키 → 계정 → Accept-Language)
  const locale = isValidLocale(explicit) ? explicit : await getRequestLocale();

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
