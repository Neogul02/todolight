import { describe, expect, it } from 'vitest';
import { inviteLabel, looksLikeEmail, normalizeHandle } from './handle';

describe('normalizeHandle', () => {
  it('앞의 @와 대문자를 정리한다', () => {
    expect(normalizeHandle('@Neogul02')).toBe('neogul02');
    expect(normalizeHandle('  jin.h_1 ')).toBe('jin.h_1');
  });
  it('형식이 틀리면 null', () => {
    expect(normalizeHandle('ab')).toBeNull();
    expect(normalizeHandle('_abc')).toBeNull();
    expect(normalizeHandle('한글아이디')).toBeNull();
    expect(normalizeHandle('a'.repeat(21))).toBeNull();
    expect(normalizeHandle('has space')).toBeNull();
  });
});

describe('looksLikeEmail', () => {
  it('가운데 @가 있으면 이메일', () => {
    expect(looksLikeEmail('a@b.com')).toBe(true);
    expect(looksLikeEmail('@neogul02')).toBe(false);
    expect(looksLikeEmail('neogul02')).toBe(false);
  });
});

describe('inviteLabel', () => {
  it('이메일이 없으면 @아이디', () => {
    expect(inviteLabel('a@b.com', 'x')).toBe('a@b.com');
    expect(inviteLabel(null, 'neogul02')).toBe('@neogul02');
  });
});
