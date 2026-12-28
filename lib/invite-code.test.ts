import { describe, expect, it } from 'vitest';
import { formatInviteCode, normalizeInviteCode } from './invite-code';

describe('normalizeInviteCode', () => {
  it('코드·끊어 적은 코드·소문자·링크를 모두 받는다', () => {
    for (const input of [
      'ABCD2345',
      ' abcd-2345 ',
      'ABCD 2345',
      'https://todolight.vercel.app/join/ABCD2345',
      'https://todolight.vercel.app/join/abcd-2345?utm=x',
      '우리 팀에서 같이해요\nhttps://todolight.vercel.app/join/ABCD2345\n코드 ABCD-2345',
    ]) {
      expect(normalizeInviteCode(input)).toBe('ABCD2345');
    }
  });

  it('코드가 아니면 null', () => {
    for (const input of ['', 'ABCD234', 'ABCD23456', 'ABCD234O', 'ABCD2341', '가나다라마바사아']) {
      expect(normalizeInviteCode(input)).toBeNull();
    }
  });

  it('끊어 적은 것을 다시 읽을 수 있다', () => {
    expect(formatInviteCode('ABCD2345')).toBe('ABCD-2345');
    expect(normalizeInviteCode(formatInviteCode('ABCD2345'))).toBe('ABCD2345');
  });
});
