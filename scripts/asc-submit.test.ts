import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseListing } from './asc-submit.mjs';

const listing = parseListing(readFileSync('docs/app-store-listing.md', 'utf8'));

describe('App Store 제출 문구', () => {
  it('네 언어의 새로운 기능을 같은 줄 수로 읽는다', () => {
    expect(Object.keys(listing.whatsNew)).toEqual(['ko', 'en-US', 'ja', 'zh-Hans']);
    const lines = Object.values(listing.whatsNew).map(text => String(text).split('\n').length);
    expect(new Set(lines).size).toBe(1);
    expect(listing.whatsNew.ko).toMatch(/[가-힣]/);
    expect(listing.whatsNew.ja).toMatch(/[ぁ-ん]/);
  });

  it('App Store Connect의 4000자 제한을 넘지 않는다', () => {
    for (const text of [...Object.values(listing.whatsNew), listing.notes]) {
      expect(String(text).length).toBeLessThanOrEqual(4000);
    }
  });

  it('문단이 없으면 조용히 비우지 않고 알린다', () => {
    expect(() => parseListing('## 한국어\n')).toThrow('못 찾았어요');
  });
});
