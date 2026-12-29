import { describe, expect, it } from 'vitest';
import { isNetworkError } from './network-error';

describe('isNetworkError', () => {
  it('브라우저별 연결 실패 원문', () => {
    expect(isNetworkError('Failed to fetch')).toBe(true);
    expect(isNetworkError('Load failed')).toBe(true);
    expect(isNetworkError('NetworkError when attempting to fetch resource.')).toBe(true);
  });
  it('서버가 준 문구는 건드리지 않는다', () => {
    expect(isNetworkError('할 일을 찾을 수 없어요.')).toBe(false);
    expect(isNetworkError('Failed to save')).toBe(false);
  });
});
