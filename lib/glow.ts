/**
 * 화면 위쪽 빛(globals.css의 canvas-tint · glow-pulse).
 *
 * 빛의 색은 기기 시각의 시간대가 정한다. 첫 페인트 전 값은 layout.tsx 인라인 스크립트가
 * 같은 경계로 정하고, 여기 daypartAt은 켜 둔 채로 시간대를 넘길 때 갈아 끼우는 쪽이 쓴다.
 * 두 곳의 경계가 어긋나면 새로고침할 때마다 색이 한 번 튄다.
 */
export type Daypart = 'morning' | 'day' | 'evening';

export function daypartAt(date: Date): Daypart {
  const h = date.getHours();
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  return 'evening';
}

export const GLOW_PULSE_ID = 'glow-pulse';

/**
 * 할 일을 끝낸 순간 위쪽 빛을 한 번 밝혔다 되돌린다.
 *
 * 이 앱에서 가장 자주 하는 "좋은 일"에만 반응하는 빛이다 — 다른 동작에는 붙이지 않는다.
 * 모든 동작이 빛나면 아무것도 빛나지 않는 것과 같다.
 * 모션 줄이기를 켠 사람에게는 아무것도 하지 않는다.
 */
export function pulseGlow() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.getElementById(GLOW_PULSE_ID);
  if (!el || typeof el.animate !== 'function') return;
  el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], {
    duration: 600,
    easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  });
}
