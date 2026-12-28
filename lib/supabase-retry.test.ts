import { describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { withClockSkewRetry } from './supabase-retry';

const skew = () =>
  new Response('{"code":"PGRST303","details":null,"hint":null,"message":"JWT issued at future"}', { status: 401 });
const ok = () => new Response('[{"id":1}]', { status: 200, headers: { 'content-type': 'application/json' } });

function clientWith(...responses: Response[]) {
  const base = vi.fn<typeof fetch>();
  for (const r of responses) base.mockResolvedValueOnce(r);
  const db = createClient('http://db.test', 'sb_secret_test', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: withClockSkewRetry(base, [0, 0]) },
  });
  return { base, db };
}

describe('withClockSkewRetry', () => {
  it('시계 차이로 거절된 쓰기를 같은 내용으로 다시 보낸다', async () => {
    const { base, db } = clientWith(skew(), ok());
    const { data, error } = await db.from('todos').insert({ title: '가' }).select();
    expect(error).toBeNull();
    expect(data).toEqual([{ id: 1 }]);
    expect(base).toHaveBeenCalledTimes(2);
    expect(base.mock.calls[1][1]?.body).toBe(base.mock.calls[0][1]?.body);
  });

  it('다른 401은 다시 보내지 않고 그대로 돌려준다', async () => {
    const { base, db } = clientWith(new Response('{"message":"Invalid API key"}', { status: 401 }));
    const { error } = await db.from('todos').select();
    expect(error?.message).toBe('Invalid API key');
    expect(base).toHaveBeenCalledTimes(1);
  });

  it('계속 거절되면 정해 둔 횟수에서 멈추고 오류를 돌려준다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { base, db } = clientWith(skew(), skew(), skew());
    const { error } = await db.from('todos').select();
    expect(error?.code).toBe('PGRST303');
    expect(base).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });
});
