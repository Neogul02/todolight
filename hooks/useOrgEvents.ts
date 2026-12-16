'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  createOrgEvent,
  deleteOrgEvent,
  restoreOrgEvent,
  updateOrgEvent,
} from '@/app/actions/events';
import { showMsg, showUndo } from '@/lib/toast';
import { reads } from '@/lib/api-read';
import { eventKeys } from '@/lib/query-keys';
import type { OrgEvent } from '@/types/db';

export { eventKeys };

export function useOrgEvents(orgId: string | null) {
  return useQuery({
    queryKey: eventKeys.all(orgId ?? ''),
    enabled: !!orgId,
    queryFn: async (): Promise<OrgEvent[]> => {
      const res = await reads.orgEvents(orgId!);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    // useOrgBoard.ts의 useOrgTodos와 같은 이유 — 모바일 백그라운드 복귀 안전망.
    // 전역 기본값(refetchOnWindowFocus: false, staleTime: 60초)을 여기서만 오버라이드한다 —
    // staleTime을 30초로 낮춘 것도 완화가 아니라 포커스 복귀 시 재조회가 반드시 걸리게 하려는 쪽이다.
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

/**
 * 일정 쓰기.
 * 할 일과 달리 낙관적으로 그리지 않는다 — 하루에 몇 번 만들지 않는 데다,
 * 기간이 바뀌면 달력 띠 배치가 통째로 달라져서 되돌릴 때 화면이 더 어지럽다.
 */
export function useEventMutations(orgId: string | null) {
  const queryClient = useQueryClient();
  const t = useTranslations('toast');
  const tCommon = useTranslations('common');
  const key = eventKeys.all(orgId ?? '');
  const resync = () => queryClient.invalidateQueries({ queryKey: key });

  const restore = useMutation({
    mutationFn: async (eventId: string) => {
      const res = await restoreOrgEvent(eventId);
      if (!res.success) throw new Error(res.error);
    },
    onError: (e: Error) => showMsg(e.message, 'error'),
    onSettled: resync,
  });

  const create = useMutation({
    mutationFn: async (input: {
      title: string;
      color: string;
      startDate: string;
      endDate: string;
    }) => {
      const res = await createOrgEvent({ orgId: orgId!, ...input });
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onSuccess: () => {
      showMsg(t('eventCreated'), 'success');
      resync();
    },
    onError: (e: Error) => showMsg(e.message, 'error'),
  });

  const update = useMutation({
    mutationFn: async (input: {
      eventId: string;
      title?: string;
      color?: string;
      startDate?: string;
      endDate?: string;
    }) => {
      const { eventId, ...patch } = input;
      const res = await updateOrgEvent(eventId, patch);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    onSuccess: () => {
      showMsg(t('eventUpdated'), 'success');
      resync();
    },
    onError: (e: Error) => showMsg(e.message, 'error'),
  });

  const remove = useMutation({
    mutationFn: async (eventId: string) => {
      const res = await deleteOrgEvent(eventId);
      if (!res.success) throw new Error(res.error);
      return eventId;
    },
    // 확인 창 없이 지우는 대신 되돌릴 기회를 준다 (소프트 삭제라 행은 남아 있다)
    onSuccess: eventId => {
      showUndo(t('eventDeleted'), tCommon('undo'), () => restore.mutate(eventId));
      resync();
    },
    onError: (e: Error) => showMsg(e.message, 'error'),
  });

  return { create, update, remove };
}
