import { LogoMark } from '@/components/LogoMark';

/** 로그인 화면과 같은 틀 — 링크로 처음 온 사람이 만나는 첫 화면이다 */
export function JoinFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-5 py-10 pb-safe sm:px-6 sm:py-12">
      <LogoMark size={56} />
      {children}
    </main>
  );
}
