import type { MemberSummary, Profile, Todo } from '@/types/db';
import type { OrgWithRole } from '@/app/(app)/OrgContext';

/**
 * 마지막으로 본 보드 한 장을 브라우저에 둔다 — iOS `OfflineCache`와 같은 일.
 *
 * 예전엔 웹을 열면 서버가 조직·프로필·보드를 다 읽을 때까지 스켈레톤만 보였다. 잠든 서버리스를
 * 깨우고(0.9초씩) 로그인 토큰을 갱신하면(0.9초) 그게 그대로 첫 화면 대기였다. 이제는 이 캐시로
 * **먼저 그리고** 서버 응답이 오면 덮는다.
 *
 * - 한 사람, 한 조직 것만 둔다(마지막으로 보던 조직). 다른 계정으로 들어오면 쓰지 않는다.
 * - 로그아웃·계정 삭제 때 지운다(`clearBoardCache`) — 이 기기를 다음에 쓰는 사람이 보면 안 된다.
 * - 쿠키(`BOARD_CACHE_COOKIE`)는 "이 브라우저에 그릴 게 있다"는 신호다. 서버는 그게 있으면
 *   데이터를 기다리지 않고 셸부터 보낸다(`(app)/layout.tsx` · `board/page.tsx`).
 *   값은 사용자 id라 다른 계정의 신호로 오인하지 않는다.
 */
const STORAGE_KEY = 'todolight_board_cache';
export const BOARD_CACHE_COOKIE = 'todolight_board_cached';
const VERSION = 1;

export interface BoardCache {
  v: typeof VERSION;
  userId: string;
  savedAt: number;
  orgs: OrgWithRole[];
  profile: Profile;
  orgId: string;
  members: MemberSummary[];
  todos: Todo[];
  doneTotals: Record<string, number>;
}

export function loadBoardCache(userId: string): BoardCache | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as BoardCache;
    return value.v === VERSION && value.userId === userId ? value : null;
  } catch {
    return null;
  }
}

export function saveBoardCache(value: Omit<BoardCache, 'v' | 'savedAt'>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...value, v: VERSION, savedAt: Date.now() }));
    document.cookie = `${BOARD_CACHE_COOKIE}=${value.userId}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  } catch {
    // 저장 공간이 꽉 찼거나 막혀 있으면 그냥 캐시 없이 간다
  }
}

export function clearBoardCache(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
  document.cookie = `${BOARD_CACHE_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
