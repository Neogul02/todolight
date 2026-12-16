import type { SupabaseClient } from '@supabase/supabase-js';

type GetClaimsOptions = NonNullable<Parameters<SupabaseClient['auth']['getClaims']>[1]>;
export type Jwks = NonNullable<GetClaimsOptions['jwks']>;

/**
 * JWT 검증 공개 키 묶음 — **빌드할 때 받아 둔 것**(next.config.mjs가 `SUPABASE_JWKS`로 넣는다).
 *
 * `getClaims()`는 서명 검증에 쓸 공개 키를 `/auth/v1/.well-known/jwks.json`에서 받아 오고
 * 10분만 들고 있는다. 서버리스는 인스턴스가 깰 때마다 메모리가 비어서, 잠든 서버의 첫 요청이
 * 그 받기(0.2~0.6초, 2026-12-16 Supabase 로그 실측)를 **로그인 확인보다 먼저** 기다렸다 —
 * 하루 40번 넘게.
 *
 * 키를 여기서 넘겨 주면 `kid`가 맞을 때 네트워크를 타지 않는다. 키를 돌려서(rotate) `kid`가
 * 안 맞으면 SDK가 원래대로 받아 오므로 깨지지 않고 예전 속도로 돌아갈 뿐이다.
 * 빌드 때 못 받았으면(값이 비었으면) 아무것도 넘기지 않는다 — 지금과 똑같이 동작한다.
 */
let parsed: Jwks | undefined | null = null;

export function bundledJwks(): Jwks | undefined {
  if (parsed !== null) return parsed;
  parsed = undefined;
  const raw = process.env.SUPABASE_JWKS;
  if (raw) {
    try {
      const value = JSON.parse(raw) as { keys?: Jwks['keys'] };
      if (Array.isArray(value.keys) && value.keys.length > 0) parsed = { keys: value.keys };
    } catch {
      // 망가진 값이면 없는 것과 같다 — 런타임에 받아 온다
    }
  }
  return parsed;
}
