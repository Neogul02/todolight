import { beforeEach, describe, expect, it, vi } from 'vitest';

const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => void data.set(k, v),
  removeItem: (k: string) => void data.delete(k),
});

/** 창을 닫았다 다시 연 것처럼 — 저장된 것만 남고 모듈 상태는 새로 시작한다 */
async function reopen() {
  vi.resetModules();
  return import('./outbox');
}

const create = (id: string) =>
  ({ kind: 'create', id, orgId: 'o', title: id, ownerId: 'u', dueDate: null }) as const;

describe('outbox', () => {
  beforeEach(() => data.clear());

  it('닫았다 열면 적힌 순서대로 보내고 비운다', async () => {
    const before = await reopen();
    before.keepInOutbox('u', create('a'));
    before.keepInOutbox('u', { kind: 'status', id: 'a', status: 'done' });
    const after = await reopen();
    const sent: string[] = [];
    expect(await after.flushOutbox('u', async w => (sent.push(w.kind), null), () => {})).toBe(2);
    expect(sent).toEqual(['create', 'status']);
    expect(after.outboxCount('u')).toBe(0);
  });

  it('이 탭이 들고 있는 것과 다른 계정의 것은 보내지 않는다', async () => {
    const before = await reopen();
    before.keepInOutbox('other', create('a'));
    const after = await reopen();
    after.keepInOutbox('u', create('b'));
    const send = vi.fn(async () => null);
    expect(await after.flushOutbox('u', send, () => {})).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('닿지 못하면 남겨 두고, 거절되면 버리고 알린다', async () => {
    (await reopen()).keepInOutbox('u', create('a'));
    const after = await reopen();
    await after.flushOutbox('u', async () => { throw new Error('Failed to fetch'); }, () => {});
    expect(after.outboxCount('u')).toBe(1);
    const rejected = vi.fn();
    await after.flushOutbox('u', async () => '권한이 없어요', rejected);
    expect(rejected).toHaveBeenCalledWith('권한이 없어요');
    expect(after.outboxCount('u')).toBe(0);
  });

  it('이미 들어간 추가는 오류로 알리지 않는다', async () => {
    (await reopen()).keepInOutbox('u', create('a'));
    const after = await reopen();
    const rejected = vi.fn();
    await after.flushOutbox('u', async () => 'duplicate key value violates unique constraint', rejected);
    expect(rejected).not.toHaveBeenCalled();
  });
});
