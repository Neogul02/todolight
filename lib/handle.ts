/**
 * @아이디 — 이메일 없이 사람을 가리키는 이름표(`profiles.handle`).
 *
 * 규칙은 DB 체크 제약(`profiles_handle_format`)과 **같은 식**이어야 한다 — 한쪽만 고치면
 * raw DB 에러가 그대로 토스트에 뜬다. iOS `Handle.pattern`도 같은 값.
 */
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9_.]{2,19}$/;

/** 앞의 `@`·공백을 떼고 소문자로. 형식이 틀리면 null */
export function normalizeHandle(input: string): string | null {
  const h = input.trim().replace(/^@+/, '').toLowerCase();
  return HANDLE_PATTERN.test(h) ? h : null;
}

/**
 * 초대 칸 하나가 이메일과 아이디를 둘 다 받는다.
 * `@`가 맨 앞이 아니라 가운데 있으면 이메일, 아니면 아이디로 본다.
 */
export function looksLikeEmail(input: string): boolean {
  const s = input.trim();
  return s.indexOf('@') > 0;
}

/**
 * 초대 행을 화면·옛 앱으로 보낼 때의 `email` 칸.
 * 아이디로 보낸 초대는 이메일이 없다 — iOS 1.0·1.1은 이 칸을 문자열로 읽으므로(빠지면 디코딩이
 * 통째로 실패해 초대 목록이 안 뜬다) `@아이디`를 대신 싣는다. 옛 앱에서도 그대로 읽힌다.
 */
export function inviteLabel(email: string | null, handle: string | null | undefined): string {
  if (email) return email;
  return handle ? `@${handle}` : '';
}
