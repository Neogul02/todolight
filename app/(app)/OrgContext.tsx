'use client';

import { createContext, useContext } from 'react';
import type { MemberRole, Organization, Profile } from '@/types/db';

export type OrgWithRole = Organization & { role: MemberRole; member_count: number };

interface AppContextValue {
  userId: string;
  email: string | null;
  profile: Profile | null;
  orgs: OrgWithRole[];
  activeOrgId: string | null;
  activeOrg: OrgWithRole | null;
  selectOrg: (id: string) => void;
  /**
   * 조직 목록 쿼리 상태. `orgs.length === 0`만으로는 "진짜 조직이 없음"과
   * "아직 못 불러옴(pending)" · "불러오다 실패함(error)"을 구분할 수 없다 —
   * 구분 안 하면 로딩 중이거나 일시적으로 실패했을 때도 "조직이 없다" 화면이 뜬다.
   */
  orgsStatus: 'pending' | 'error' | 'success';
  /** orgsStatus === 'error'일 때 다시 불러오기 */
  retryOrgs: () => void;
  /** 프로필 메뉴 시트 열기 — 조직 전환과 받은 초대가 그 안에 있다 */
  openMenu: () => void;
  /** 받은 초대 수 */
  pendingInvites: number;
  /** 현재 조직에서 내가 방장/관리자인지 */
  isManager: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppContextProvider({
  value,
  children,
}: {
  value: AppContextValue;
  children: React.ReactNode;
}) {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp은 AppShell 안에서만 쓸 수 있습니다.');
  return ctx;
}
