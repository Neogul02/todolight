import type { MemberSummary } from '@/types/db';

/**
 * 나는 늘 맨 앞, 그다음은 내가 정한 순서(profiles.member_order), 그 목록에 없는
 * (새로 들어온) 사람은 이름순으로 끝에. iOS `BoardStore.order`와 같은 규칙이다.
 */
export function orderMembers(
  members: MemberSummary[],
  userId: string,
  saved: string[],
  locale: string
): MemberSummary[] {
  const others = new Map(members.filter(m => m.user_id !== userId).map(m => [m.user_id, m]));
  const inSaved: MemberSummary[] = [];
  for (const id of saved) {
    const m = others.get(id);
    if (!m) continue;
    inSaved.push(m);
    others.delete(id);
  }
  const rest = [...others.values()].sort((a, b) =>
    a.display_name.localeCompare(b.display_name, locale)
  );
  return [...members.filter(m => m.user_id === userId), ...inSaved, ...rest];
}
