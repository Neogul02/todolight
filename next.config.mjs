import { createRequire } from 'module';
import createNextIntlPlugin from 'next-intl/plugin';

const { version: appVersion } = createRequire(import.meta.url)('./package.json');

/*
  JWT 검증 공개 키를 빌드할 때 한 번 받아 둔다(lib/supabase-jwks.ts 참고).
  잠든 서버리스가 깰 때마다 이걸 받느라 첫 요청이 0.2~0.6초 늦었다.
  못 받으면 빈 값 — 런타임이 예전처럼 받아 오므로 빌드를 막지 않는다.
*/
async function loadJwks() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return '';
  try {
    const res = await fetch(`${url}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return '';
    const body = await res.json();
    return Array.isArray(body?.keys) && body.keys.length > 0 ? JSON.stringify({ keys: body.keys }) : '';
  } catch {
    return '';
  }
}

const supabaseJwks = await loadJwks();

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
    NEXT_PUBLIC_GIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
    // 공개 키라 새어도 상관없지만 서버 코드(lib/supabase-jwks.ts)만 읽는다
    SUPABASE_JWKS: supabaseJwks,
  },
};

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

export default withNextIntl(nextConfig);
