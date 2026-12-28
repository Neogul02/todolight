import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { patchOrg } from './org-cache';

describe('patchOrg', () => {
  it('바꾼 조직만, 바꾼 칸만 고친다', async () => {
    const client = new QueryClient();
    client.setQueryData(['my-orgs'], [
      { id: 'a', name: '가', image_url: 'old', role: 'owner' },
      { id: 'b', name: '나', image_url: null, role: 'member' },
    ]);
    await patchOrg(client, 'a', { image_url: 'new' });
    await patchOrg(client, 'b', { name: '다' });
    expect(client.getQueryData(['my-orgs'])).toEqual([
      { id: 'a', name: '가', image_url: 'new', role: 'owner' },
      { id: 'b', name: '다', image_url: null, role: 'member' },
    ]);
  });

  it('먼저 떠난 조회가 늦게 와도 바꾼 값을 덮지 않는다', async () => {
    const client = new QueryClient();
    const old = [{ id: 'a', name: '옛 이름' }];
    client.setQueryData(['my-orgs'], old);
    const late = client
      .fetchQuery({ queryKey: ['my-orgs'], queryFn: () => new Promise(r => setTimeout(() => r(old), 20)) })
      .catch(() => {});
    await patchOrg(client, 'a', { name: '새 이름' });
    await late;
    await new Promise(r => setTimeout(r, 30));
    expect(client.getQueryData(['my-orgs'])).toEqual([{ id: 'a', name: '새 이름' }]);
  });
});
