'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { createTodo, deleteTodo, setTodoStatus, updateTodo } from '@/app/actions/todos';
import { flushOutbox, outboxCount, subscribeOutbox, type OutboxWrite } from '@/lib/outbox';
import { showMsg } from '@/lib/toast';

async function send(write: OutboxWrite): Promise<string | null> {
  const res = await (write.kind === 'create'
    ? createTodo(write)
    : write.kind === 'status'
      ? setTodoStatus(write.id, write.status)
      : write.kind === 'edit'
        ? updateTodo(write.id, { title: write.title, dueDate: write.dueDate })
        : deleteTodo(write.id));
  return res.success ? null : res.error;
}

/** 지난번에 못 보낸 것을 열 때와 다시 연결될 때 보낸다. 화면에 띄울 연결 상태와 남은 개수를 돌려준다. */
export function useOutbox(userId: string): { online: boolean; waiting: number } {
  const queryClient = useQueryClient();
  const online = useSyncExternalStore(
    notify => onlineManager.subscribe(notify),
    () => onlineManager.isOnline(),
    () => true
  );
  const waiting = useSyncExternalStore(subscribeOutbox, () => outboxCount(userId), () => 0);

  useEffect(() => {
    if (!online) return;
    flushOutbox(userId, send, reason => showMsg(reason, 'error')).then(sent => {
      if (sent) queryClient.invalidateQueries({ queryKey: ['todos'] });
    });
  }, [online, userId, queryClient]);

  return { online, waiting };
}
