'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { MotionConfig } from 'framer-motion';
import { DEFAULT_THEME, isDarkTheme, isValidTheme, resolveTheme } from '@/lib/themes';

export const THEME_STORAGE_KEY = 'todolight_theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

/*
  "시스템"을 골랐으면 기기 설정이 바뀔 때마다 따라가야 한다.
  그러려면 구독을 하나 유지해야 하는데, 테마를 바꿀 때마다 갈아 끼워야 하므로
  모듈 수준에 둔다(화면 어디서 applyTheme을 부르든 구독은 하나뿐이다).
*/
let darkQuery: MediaQueryList | null = null;
let onSystemChange: (() => void) | null = null;

function unsubscribe() {
  if (darkQuery && onSystemChange) darkQuery.removeEventListener('change', onSystemChange);
  darkQuery = null;
  onSystemChange = null;
}

function paint(preference: string) {
  const prefersDark = window.matchMedia(DARK_QUERY).matches;
  const resolved = resolveTheme(preference, prefersDark);
  document.documentElement.dataset.theme = resolved;

  /*
    상태 바 색은 layout.tsx의 인라인 스크립트가 첫 페인트 전에 한 번 맞춰 두지만, 그건
    새로고침 시점 값이다 — 여기서 테마를 바꾸거나(설정 화면) "시스템"을 쓰는 중 기기 설정이
    바뀌면 메타 태그도 같이 따라가야 다음에 앱을 열었을 때도 어긋나지 않는다.
  */
  const meta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (meta) meta.setAttribute('content', isDarkTheme(resolved) ? 'black' : 'default');
}

export function applyTheme(theme: string) {
  const preference = isValidTheme(theme) ? theme : DEFAULT_THEME;
  localStorage.setItem(THEME_STORAGE_KEY, preference);

  unsubscribe();
  if (preference === 'system') {
    darkQuery = window.matchMedia(DARK_QUERY);
    onSystemChange = () => paint('system');
    darkQuery.addEventListener('change', onSystemChange);
  }
  paint(preference);
}

/**
 * 첫 칠은 layout.tsx의 인라인 스크립트가 이미 해 뒀다(깜빡임 방지).
 * 여기서는 "시스템" 구독만 다시 걸어 준다.
 */
function ThemeSync() {
  useEffect(() => {
    const cached = localStorage.getItem(THEME_STORAGE_KEY);
    applyTheme(isValidTheme(cached) ? cached! : DEFAULT_THEME);
    return unsubscribe;
  }, []);
  return null;
}

export default function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            gcTime: 10 * 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeSync />
      {/*
        모션 줄이기를 켠 사람에게 framer-motion의 이동·크기 애니메이션을 끈다(투명도는 남는다).
        CSS 애니메이션은 globals.css의 미디어 쿼리가 끄지만 framer-motion은 그걸 안 따른다.
      */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
      {/*
        검정 알약 토스트 — 화면 아래, 하단 탭바 바로 위에서 올라온다. 엄지가 있는 자리라
        「실행취소」를 누르러 손을 옮길 필요가 없다(예전엔 화면 맨 위였다).
        richColors는 sonner가 자체 팔레트를 쓰게 만들어 테마와 따로 논다 — 시맨틱 토큰으로
        직접 칠한다. accent가 테마마다 뒤집히므로(다크에선 흰 알약) 따로 손댈 게 없다.
        오류만 빨간 알약으로 채운다 — 검정 위 빨간 글자는 어느 테마에서도 읽히지 않는다.
      */}
      <Toaster
        position="bottom-center"
        // 문자열로 주면 네 변 모두에 들어가 좌우 위치까지 밀린다 — 아래만 준다
        offset={{ bottom: 'calc(env(safe-area-inset-bottom) + var(--tabbar-h) + 16px)' }}
        mobileOffset={{ bottom: 'calc(env(safe-area-inset-bottom) + var(--tabbar-h) + 16px)' }}
        toastOptions={{
          classNames: {
            // 내용만큼만 차지하는 작은 알약 — 화면을 가리지 않는다
            toast:
              'w-auto gap-2 rounded-full border-0 bg-accent px-4 py-2.5 text-[14px] font-medium text-accent-ink shadow-level-2',
            title: 'text-accent-ink',
            description: 'text-accent-ink/70',
            actionButton:
              'h-8 shrink-0 rounded-full bg-accent-ink! px-3 text-[13px] font-semibold text-accent!',
            cancelButton: 'h-8 rounded-full bg-accent-ink/15 px-3 text-[13px] text-accent-ink',
            icon: 'shrink-0 text-accent-ink/70',
            success: 'text-accent-ink',
            error: 'bg-danger! text-danger-ink!',
          },
        }}
      />
    </QueryClientProvider>
  );
}
