'use client';

import { useEffect } from 'react';
import { daypartAt, GLOW_PULSE_ID } from '@/lib/glow';

/**
 * 화면 위쪽의 빛 — 모든 화면 뒤에 깔린다(로그인·약관 포함).
 *
 * `position: fixed` 전용 레이어를 쓰는 이유: 보드·달력·가계부는 패널이 각자 내부 스크롤을
 * 하고, /team·/me·/login은 문서가 통째로 스크롤한다. body에 background-attachment: fixed로
 * 붙이면 두 경우가 갈리는 데다 iOS Safari에서 신뢰할 수 없다. 고정 레이어는 어느 쪽이든
 * 제자리에 남는다. -z-10이라 모든 콘텐츠 뒤에 깔린다 — body에 배경을 주면 안 되는 이유다
 * (globals.css의 body 주석).
 *
 * 유리 카드의 backdrop-filter가 흐릴 재료도 이 빛이다. 바닥이 단색이면 유리는 결과가 0이다.
 *
 * 시간대는 첫 페인트 전에 layout.tsx가 정해 두고, 여기서는 켜 둔 채로 경계를 넘을 때만
 * html[data-daypart]를 갈아 끼운다. React 상태가 아니라 DOM 속성이라 다시 그릴 것이 없다.
 */
export function CanvasGlow() {
  useEffect(() => {
    const sync = () => {
      const next = daypartAt(new Date());
      const root = document.documentElement;
      if (root.dataset.daypart !== next) root.dataset.daypart = next;
    };
    sync();
    const id = window.setInterval(sync, 60_000);
    // 백그라운드에 오래 있다 돌아오면 타이머가 밀려 있다 — 돌아온 순간 한 번 맞춘다
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return (
    <>
      <div aria-hidden className="canvas-tint pointer-events-none fixed inset-0 -z-10" />
      <div
        aria-hidden
        id={GLOW_PULSE_ID}
        className="glow-pulse pointer-events-none fixed inset-0 -z-10"
      />
    </>
  );
}
