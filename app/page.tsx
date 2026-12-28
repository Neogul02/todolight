import { LogoMark } from '@/components/LogoMark';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export default async function LandingPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims) redirect('/board');

  const t = await getTranslations('landing');

  return (
    <main className="mx-auto flex min-h-dvh max-w-[880px] flex-col px-5 pt-6 pb-8 sm:px-6 sm:pt-14">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <LogoMark size={28} />
          <span lang="en" className="text-title tracking-tight">
            todolight
          </span>
        </span>
        <Link
          href="/login"
          className="-mr-2 rounded-lg px-2 py-2 text-[15px] font-medium text-ink-muted transition-colors active:bg-canvas-soft sm:text-[14px] pointer-fine:hover:text-ink"
        >
          {t('login')}
        </Link>
      </header>

      <section className="mt-14 max-w-[560px] sm:mt-20">
        <h1 className="text-[34px] font-bold leading-[1.15] tracking-[var(--tracking-headline)] text-ink sm:text-display">
          {t('headingLine1')}
          <br />
          {t('headingLine2')}
        </h1>
        <p className="mt-4 text-body-sm text-ink-muted sm:mt-5 sm:text-body-md">{t('tagline')}</p>

        <div className="mt-7 flex flex-col gap-2 sm:mt-8 sm:flex-row sm:flex-wrap">
          <Link
            href="/login?mode=signup"
            className="inline-flex h-13 items-center justify-center rounded-full bg-accent px-8 text-[16px] font-medium text-accent-ink transition-transform active:scale-[0.97] sm:h-12 sm:text-[15px]"
          >
            {t('signup')}
          </Link>
          <Link
            href="/login"
            className="inline-flex h-13 items-center justify-center rounded-full bg-surface shadow-level-1 px-8 text-[16px] font-medium text-ink transition-transform active:scale-[0.97] sm:h-12 sm:text-[15px]"
          >
            {t('login')}
          </Link>
        </div>
      </section>

      {/*
        약관 링크는 **로그인하지 않아도 닿는 자리**에 있어야 한다 — App Store 심사자는
        계정을 만들기 전에 개인정보 처리방침 URL을 열어 본다. 앱 안(설정 → 약관)에도
        같은 문서가 있지만, 거기는 이미 쓰고 있는 사람만 갈 수 있다.
      */}
      <footer className="mt-auto flex flex-wrap items-center gap-x-4 pt-16 pb-safe text-caption text-ink-faint">
        <span>© {new Date().getFullYear()} todolight</span>
        <Link href="/legal/terms" className="inline-flex min-h-9 min-w-9 items-center justify-center transition-colors pointer-fine:hover:text-ink-muted">
          {t('terms')}
        </Link>
        <Link href="/legal/privacy" className="inline-flex min-h-9 min-w-9 items-center justify-center transition-colors pointer-fine:hover:text-ink-muted">
          {t('privacy')}
        </Link>
        <Link href="/support" className="inline-flex min-h-9 min-w-9 items-center justify-center transition-colors pointer-fine:hover:text-ink-muted">
          {t('support')}
        </Link>
      </footer>
    </main>
  );
}
