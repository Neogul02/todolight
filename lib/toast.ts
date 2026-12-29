import { toast } from 'sonner';
import { isNetworkError } from './network-error';

// 연결 실패 문구. toast()는 훅 밖에서 불려 번역을 못 읽으니 providers가 지금 언어로 넣어 둔다
let networkErrorText = '';
export function setNetworkErrorText(text: string) {
  networkErrorText = text;
}

export function showMsg(message: string, type: 'success' | 'error' | 'info' = 'info') {
  if (type === 'success') return toast.success(message);
  if (type === 'error') {
    // "Failed to fetch" 같은 브라우저 영어 원문을 그대로 띄우지 않는다
    return toast.error(networkErrorText && isNetworkError(message) ? networkErrorText : message);
  }
  return toast(message);
}

/**
 * 되돌릴 수 있는 동작을 알린다.
 * 지우기처럼 확인 창 없이 즉시 실행되는 동작은, 확인을 묻는 대신 되돌릴 기회를 준다.
 * undoLabel은 호출부에서 넘긴다 — sonner의 toast()는 imperative 호출이라 여기서
 * next-intl의 useTranslations를 직접 쓸 수 없다.
 */
export function showUndo(message: string, undoLabel: string, onUndo: () => void) {
  return toast(message, {
    duration: 7000,
    action: { label: undoLabel, onClick: onUndo },
  });
}
