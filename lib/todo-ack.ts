import type { Todo } from '@/types/db';

/**
 * 남이 대신 끝냈는데 주인이 아직 확인하지 않은 할 일인가.
 *
 * 이 카드는 **주인 컬럼 맨 위**에 고정되고, 주인이 체크를 한 번 더 누르면(`acknowledgeHandled`)
 * 완료 구역으로 내려간다. 푸시 하나로만 알리면 그걸 놓쳤을 때 해결된 줄도 모르기 때문이다.
 *
 * `owner_seen_at`이 아예 없는 행(마이그레이션 전 응답)은 확인한 것으로 친다 —
 * `undefined`를 "확인 대기"로 읽으면 남이 끝낸 옛 카드가 전부 위로 올라온다.
 */
export function isAwaitingOwner(todo: Pick<Todo, 'status' | 'handled_by' | 'owner_id' | 'owner_seen_at'>) {
  return (
    todo.status === 'done' &&
    !!todo.handled_by &&
    todo.handled_by !== todo.owner_id &&
    todo.owner_seen_at === null
  );
}
