import { describe, expect, it } from 'vitest';
import { frequentKey, groupFrequentTodos } from './frequent-todos';

describe('frequentKey', () => {
  it('띄어쓰기·대소문자·끝 문장부호만 무시한다', () => {
    expect(frequentKey('장 보기')).toBe(frequentKey('장보기'));
    expect(frequentKey('Weekly Report!')).toBe(frequentKey('weekly report'));
    expect(frequentKey('회의록 정리')).not.toBe(frequentKey('회의 준비'));
  });
});

describe('groupFrequentTodos', () => {
  const rows = (owner: string, titles: string[]) =>
    titles.map(title => ({ owner_id: owner, title }));

  it('3회 이상만, 많이 한 순으로 사람별로 나눈다', () => {
    const out = groupFrequentTodos([
      ...rows('a', [
        '쓰레기 버리기',
        '장보기',
        '쓰레기버리기',
        '장 보기',
        '쓰레기 버리기',
        '장보기',
        '장보기',
      ]),
      ...rows('a', ['한 번만', '두 번', '두 번']),
      ...rows('b', ['쓰레기 버리기', '쓰레기 버리기']),
    ]);
    expect(out.a).toEqual([
      { title: '장보기', count: 4 },
      { title: '쓰레기 버리기', count: 3 },
    ]);
    expect(out.b).toBeUndefined();
  });

  it('제목은 가장 최근 표기(먼저 온 것)를 쓴다', () => {
    const out = groupFrequentTodos(rows('a', ['장 보기', '장보기', '장보기']));
    expect(out.a[0].title).toBe('장 보기');
  });
});
