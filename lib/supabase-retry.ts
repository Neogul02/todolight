/**
 * 게이트웨이와 DB의 시계가 어긋나 거절된 요청을 다시 보낸다.
 *
 * `sb_secret_` 키는 Supabase 게이트웨이가 요청마다 짧은 JWT로 바꿔 PostgREST에 넘기는데, 두 서버의
 * 시계가 조금만 어긋나도 "JWT issued at future"(PGRST303 · 401)로 거절된다. 하루 열 번쯤 나오고,
 * 그때 보드 조회나 쓰기가 통째로 실패했다(supabase/supabase#49655 · #50651 — 고쳐지면 걷어 낸다).
 *
 * **쓰기도 다시 보내도 된다** — 토큰을 보는 단계에서 거절된 것이라 쿼리는 시작도 안 했다.
 * 다른 401(틀린 키 등)은 다시 보내지 않는다.
 */
const RETRY_DELAYS_MS = [250, 750, 1500];

async function isClockSkew(res: Response): Promise<boolean> {
  if (res.status !== 401) return false;
  if (res.headers.get('proxy-status')?.includes('PGRST303')) return true;
  // 본문은 부른 쪽이 읽어야 하므로 복사본을 본다
  return (await res.clone().text()).includes('PGRST303');
}

export function withClockSkewRetry(baseFetch: typeof fetch, delays = RETRY_DELAYS_MS): typeof fetch {
  return async (input, init) => {
    let res = await baseFetch(input, init);
    for (const delay of delays) {
      if (!(await isClockSkew(res))) return res;
      await new Promise(resolve => setTimeout(resolve, delay));
      res = await baseFetch(input, init);
    }
    if (await isClockSkew(res)) console.error('[supabase] PGRST303 — 다시 보내도 거절됐어요');
    return res;
  };
}
