/**
 * 초대 코드 — 링크(`/join/<code>`)와 손으로 치는 코드가 같은 값이다.
 *
 * 헷갈리는 글자(0·O, 1·I·L)를 뺐다. 읽어 주거나 보고 치는 코드라서다.
 * DB 체크 제약(`org_invite_links.code`)이 이 모양을 받는다.
 */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 8;
export const INVITE_LINK_DAYS = 7;

const PATTERN = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);

/** 코드·`ABCD-2345`·링크 통째로 — 무엇을 붙여넣든 코드만 꺼낸다. 코드가 아니면 null */
export function normalizeInviteCode(input: string): string | null {
  const fromLink = input.match(/\/join\/([^/?#\s]+)/i)?.[1];
  const code = (fromLink ?? input).replace(/[\s-]/g, '').toUpperCase();
  return PATTERN.test(code) ? code : null;
}

/** 화면에 적을 때는 네 글자씩 끊는다 */
export function formatInviteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
