import { expect, test } from 'vitest';
import type { MemberSummary } from '@/types/db';
import { orderMembers } from './member-order';

const m = (user_id: string, display_name: string) => ({ user_id, display_name }) as MemberSummary;

test('나 → 내가 정한 순서 → 처음 보는 사람은 이름순 (iOS MemberOrderTests와 같은 경우)', () => {
  const list = [m('c', '다연'), m('me', '나'), m('a', '가람'), m('b', '나래'), m('d', '라온')];
  const ordered = orderMembers(list, 'me', ['d', 'gone', 'b'], 'ko');
  expect(ordered.map(x => x.user_id)).toEqual(['me', 'd', 'b', 'a', 'c']);
});
