import type { QueryClient } from '@tanstack/react-query';
import type { MemberSummary, Profile, Todo } from '@/types/db';

/**
 * 내 사진·이름을 바꾼 직후, 화면에 이미 떠 있는 캐시를 그 자리에서 고친다.
 *
 * 내 얼굴은 한 캐시에만 있지 않다 — 셸 아바타는 `['my-profile']`, 보드 컬럼·칩·같이하기·넘기기는
 * 조직마다의 `['members', orgId]`, 메모 작성자는 `['todos', orgId]`의 notes가 각자 들고 있다.
 * `router.refresh()`는 서버 프롭만 바꾸고 그 프롭은 initialData라 이 캐시들에 안 들어가서,
 * 사진을 바꿔도 앱을 다시 켤 때까지 옛 얼굴이 남아 있었다.
 *
 * 값을 직접 넣고(새로 읽기를 기다리지 않는다) 그다음 서버로 한 번 맞춘다.
 * 열려 있는 모든 조직을 한꺼번에 고친다 — 지금 조직만 고치면 조직을 바꾸는 순간 옛 얼굴이 나온다.
 */
export function patchMyIdentity(
  queryClient: QueryClient,
  userId: string,
  patch: { avatar_url?: string | null; display_name?: string }
) {
  queryClient.setQueryData<Profile>(['my-profile'], old => (old ? { ...old, ...patch } : old));

  queryClient.setQueriesData<MemberSummary[]>({ queryKey: ['members'] }, old =>
    old?.map(m => (m.user_id === userId ? { ...m, ...patch } : m))
  );

  const notePatch = {
    ...('avatar_url' in patch ? { author_avatar_url: patch.avatar_url ?? null } : {}),
    ...('display_name' in patch ? { author_name: patch.display_name } : {}),
  };
  queryClient.setQueriesData<Todo[]>({ queryKey: ['todos'] }, old =>
    old?.map(t =>
      t.notes?.some(n => n.author_id === userId)
        ? { ...t, notes: t.notes.map(n => (n.author_id === userId ? { ...n, ...notePatch } : n)) }
        : t
    )
  );

  queryClient.invalidateQueries({ queryKey: ['my-profile'] });
  queryClient.invalidateQueries({ queryKey: ['members'] });
}
