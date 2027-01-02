/**
 * 저장에 실패한 메모 — 대신 처리·넘기기는 시트를 바로 닫고 보내므로, 실패하면 적은 글이 시트와 함께
 * 사라졌다. 여기 맡겨 두면 같은 할 일의 시트를 다시 열 때 그대로 채워져 있다. 이 탭에서만 산다.
 */
type Kind = 'handoff' | 'give';
const notes = new Map<string, string>();

export function keepUnsentNote(kind: Kind, todoId: string, note: string) {
  if (note) notes.set(`${kind}:${todoId}`, note);
}

/** 시트를 열 때 읽는다. 지우지는 않는다 — 열었다 그냥 닫아도 글은 남아야 한다 */
export function unsentNote(kind: Kind, todoId: string): string {
  return notes.get(`${kind}:${todoId}`) ?? '';
}

/** 다시 보내는 순간 지운다. 또 실패하면 그때 다시 맡긴다 */
export function dropUnsentNote(kind: Kind, todoId: string) {
  notes.delete(`${kind}:${todoId}`);
}
