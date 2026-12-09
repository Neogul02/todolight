import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase-admin', () => ({ getSupabaseAdmin: () => ({}) }));
const { pushText, rangeText, isDeadToken } = await import('./push');

// 사용자와 확정한 문구 표(15종) 그대로인지
describe('pushText', () => {
  const p = { actor: '진우', title: '거래처 견적서 보내기', org: 'Hiyori Sando' };
  it('남이 내 할 일을 건드릴 때', () => {
    expect(pushText('requested', { ...p, due: '2026-11-25' }, 'ko')).toEqual({
      title: '진우님이 할 일을 부탁했어요',
      body: '거래처 견적서 보내기 · 11월 25일 마감',
    });
    expect(pushText('given', { ...p, note: '이거 좀 부탁해요' }, 'ko').body).toBe('거래처 견적서 보내기 "이거 좀 부탁해요"');
    expect(pushText('handled', p, 'ko').title).toBe('진우님이 내 할 일을 끝냈어요');
    expect(pushText('noted', { ...p, note: '금액 확인 필요해요' }, 'ko').body).toBe('거래처 견적서 보내기: 금액 확인 필요해요');
    expect(pushText('requestDone', p, 'ko').title).toBe('진우님이 부탁한 일을 끝냈어요');
  });
  it('조직 소식과 나에게 오는 것', () => {
    expect(pushText('eventNew', { title: '강남 신세계 팝업', range: rangeText('2026-11-05', '2026-11-12') }, 'ko')).toEqual({
      title: '새 일정이 생겼어요',
      body: '강남 신세계 팝업 · 11/5~11/12',
    });
    expect(pushText('invited', { actor: '진형', org: 'Hiyori Sando' }, 'ko').title).toBe('Hiyori Sando에 초대받았어요');
    expect(pushText('digest', { title: '견적서', count: 3 }, 'ko')).toEqual({ title: '오늘 마감 3개', body: '견적서 외 2개' });
    expect(pushText('digest', { title: '견적서', count: 1 }, 'en')).toEqual({ title: '1 due today', body: '견적서' });
  });
  it('일본어', () => {
    expect(pushText('requested', { ...p, due: '2026-11-25' }, 'ja')).toEqual({
      title: '진우さんからタスクの依頼が届きました',
      body: '거래처 견적서 보내기 · 11月25日まで',
    });
    expect(pushText('digest', { title: '見積書', count: 3 }, 'ja')).toEqual({
      title: '今日が期限のタスク 3件',
      body: '見積書 ほか2件',
    });
    expect(pushText('invited', { org: 'Hiyori Sando' }, 'ja').body).toBe('誰かさんからの招待です。タップして参加できます');
  });
  it('중국어(간체)', () => {
    expect(pushText('requested', { ...p, due: '2026-11-25' }, 'zh')).toEqual({
      title: '진우 委托了你一项待办',
      body: '거래처 견적서 보내기 · 11月25日截止',
    });
    expect(pushText('digest', { title: '报价单', count: 3 }, 'zh')).toEqual({
      title: '今天截止 3 项',
      body: '报价单 等 3 项',
    });
    expect(pushText('invited', { org: 'Hiyori Sando' }, 'zh').body).toBe('某人 邀请了你，点击即可加入');
  });
});

describe('isDeadToken', () => {
  it('지우는 건 앱 삭제(410)와 토큰 자체가 틀린 400뿐', () => {
    expect(isDeadToken({ status: 410 })).toBe(true);
    expect(isDeadToken({ status: 400, reason: 'BadDeviceToken' })).toBe(true);
  });
  it('서버 설정 탓인 400은 토큰을 지우지 않는다', () => {
    expect(isDeadToken({ status: 400, reason: 'BadTopic' })).toBe(false);
    expect(isDeadToken({ status: 400, reason: 'DeviceTokenNotForTopic' })).toBe(false);
    expect(isDeadToken({ status: 400 })).toBe(false);
    expect(isDeadToken({ status: 403, reason: 'InvalidProviderToken' })).toBe(false);
    expect(isDeadToken({ status: 0 })).toBe(false);
  });
});
