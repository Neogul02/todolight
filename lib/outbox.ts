import type { TodoStatus } from '@/types/db';

/**
 * 연결이 없을 때 한 일 — iOS `PendingWrite`와 같은 목록, 같은 규칙.
 *
 * react-query가 오프라인 쓰기를 멈춰 뒀다가 연결되면 보내 주지만, 그건 메모리에만 있다. 지하철에서
 * 적고 창을 닫으면 할 일이 말없이 사라졌다. 그래서 브라우저에도 적어 두고 다음에 열 때 보낸다.
 *
 * **다시 보내도 결과가 같은 것만** 넣는다(같은 값으로 바꾸기, 지우기, id를 정해 둔 추가).
 * 메모·대신 처리·넘기기는 사람에게 가는 일이라 몇 시간 뒤 몰래 나가면 안 된다 —
 * 그쪽은 바로 실패시키고 적은 글을 되돌려 준다.
 */
export type OutboxWrite =
  | { kind: 'create'; id: string; orgId: string; title: string; ownerId: string; dueDate: string | null }
  | { kind: 'status'; id: string; status: TodoStatus }
  | { kind: 'edit'; id: string; title?: string; dueDate?: string | null }
  | { kind: 'delete'; id: string };

interface Entry {
  key: string;
  userId: string;
  write: OutboxWrite;
}

const STORAGE_KEY = 'todolight_outbox';
const listeners = new Set<() => void>();
/** 이 탭이 들고 있는 것 — react-query가 직접 보내므로 flush가 또 보내면 안 된다 */
const own = new Set<string>();

function read(): Entry[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function store(entries: Entry[]) {
  try {
    if (entries.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 저장 공간이 막혀 있으면 이 탭이 살아 있는 동안만 보낼 수 있다
  }
  listeners.forEach(notify => notify());
}

export function keepInOutbox(userId: string, write: OutboxWrite): string {
  const key = crypto.randomUUID();
  own.add(key);
  store([...read(), { key, userId, write }]);
  return key;
}

export function dropFromOutbox(key: string | undefined) {
  if (!key) return;
  own.delete(key);
  store(read().filter(e => e.key !== key));
}

/** 로그아웃·계정 삭제 — 이 기기를 다음에 쓰는 사람에게 남기지 않는다 */
export function clearOutbox() {
  own.clear();
  store([]);
}

export function outboxCount(userId: string): number {
  return read().filter(e => e.userId === userId).length;
}

export function subscribeOutbox(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

let flushing = false;

/**
 * 지난번에 못 보낸 것을 적힌 순서대로 보낸다. 보낸 개수를 돌려준다.
 * `send`는 서버가 거절하면 이유를 돌려주고, **닿지 못하면 던진다** — 던지면 멈추고 다음에 이어 보낸다.
 * 거절된 것은 다시 보내도 같은 답이라 버리고 알린다.
 */
export async function flushOutbox(
  userId: string,
  send: (write: OutboxWrite) => Promise<string | null>,
  onRejected: (reason: string) => void
): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const entry of read().filter(e => e.userId === userId && !own.has(e.key))) {
      const reason = await send(entry.write);
      dropFromOutbox(entry.key);
      // 보내던 중에 창이 닫혔으면 서버에는 이미 들어가 있다 — id를 정해 보내므로 두 번 생기지 않는다
      const already = entry.write.kind === 'create' && !!reason && /duplicate key/i.test(reason);
      if (reason && !already) onRejected(reason);
      else sent += 1;
    }
  } catch {
    // 아직 연결이 안 된다
  } finally {
    flushing = false;
  }
  return sent;
}
