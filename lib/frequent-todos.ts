/**
 * 자주 하는 일 — 한 사람이 같은 제목의 할 일을 몇 번이나 끝냈는지 세서 추천으로 띄운다.
 *
 * **비슷한 말까지 묶지 않는다.** 대소문자·띄어쓰기·끝의 문장부호만 무시한다.
 * "장보기"와 "장 보기"는 같은 일이지만 "회의록 정리"와 "회의 준비"를 한 덩어리로 세면
 * 엉뚱한 제목이 추천에 뜬다 — 추천이 틀리면 그다음부터는 아무도 안 본다.
 *
 * 순수 함수라 서버 액션(`fetchFrequentTodos`)과 테스트가 같이 쓴다.
 */

/** 이 횟수 이상 끝낸 일만 추천한다(사용자와 3회로 정했다) */
export const FREQUENT_MIN_COUNT = 3;
/** 사람마다 보내는 개수. 컬럼에서는 이미 남아 있는 일을 빼고 그중 몇 개만 보여 준다 */
export const FREQUENT_PER_OWNER = 8;
/** 얼마나 거슬러 올라가 셀지. 계절이 바뀌면 하는 일도 바뀐다 */
export const FREQUENT_WINDOW_DAYS = 90;

export interface FrequentTodo {
  /** 가장 최근에 끝낸 그 일의 제목 그대로 — 추가할 때 이 글자를 쓴다 */
  title: string;
  count: number;
}

/** 같은 일인지 가르는 열쇠 */
export function frequentKey(title: string): string {
  return title
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[.!?~…。、，,!？！]+$/u, '');
}

/**
 * 끝낸 할 일 → 사람별 자주 하는 일.
 * `rows`는 **최근 끝낸 순**이어야 한다 — 그래야 처음 만난 제목이 가장 최근 표기다.
 */
export function groupFrequentTodos(
  rows: { owner_id: string; title: string }[],
  minCount = FREQUENT_MIN_COUNT,
  perOwner = FREQUENT_PER_OWNER
): Record<string, FrequentTodo[]> {
  const byOwner = new Map<string, Map<string, FrequentTodo & { order: number }>>();
  rows.forEach((row, order) => {
    const key = frequentKey(row.title);
    if (!key) return;
    const groups = byOwner.get(row.owner_id) ?? new Map();
    byOwner.set(row.owner_id, groups);
    const hit = groups.get(key);
    if (hit) hit.count += 1;
    else groups.set(key, { title: row.title.trim(), count: 1, order });
  });

  const out: Record<string, FrequentTodo[]> = {};
  byOwner.forEach((groups, owner) => {
    const list = [...groups.values()]
      .filter(g => g.count >= minCount)
      // 많이 한 순, 같으면 최근에 한 순
      .sort((a, b) => b.count - a.count || a.order - b.order)
      .slice(0, perOwner)
      .map(({ title, count }) => ({ title, count }));
    if (list.length > 0) out[owner] = list;
  });
  return out;
}
