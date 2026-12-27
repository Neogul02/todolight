#!/usr/bin/env bash
# UX 점검용 로컬 서버 — 운영 DB를 건드리지 않고 로그인 뒤 화면까지 눌러 본다.
#   scripts/ux-check/stack.sh up    Supabase(도커) → 시드 → 빌드 → http://127.0.0.1:3000
#   scripts/ux-check/stack.sh down  전부 내린다
# 쓰는 법은 docs/weekly-cycle.md 「매일」.
set -euo pipefail
cd "$(dirname "$0")/../.."

export SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io   # 기본 저장소(ECR)는 익명 받기가 자주 막힌다
export DO_NOT_TRACK=1
OUT="${UX_OUT:-/tmp/ux-check}"
# supabase/ 안에 config.toml을 두지 않는다 — 저장소를 Supabase에 연결하면 그 파일이 운영 설정으로 읽힌다.
# 그래서 저장소 밖에 작업 폴더를 만들고 마이그레이션만 이어 붙인다.
WORK="$OUT/project"
SB="npx -y supabase@3.8.0 --workdir $WORK"
mkdir -p "$WORK/supabase"
cp scripts/ux-check/supabase.toml "$WORK/supabase/config.toml"
cp scripts/ux-check/roles.sql "$WORK/supabase/roles.sql"
ln -sfn "$PWD/supabase/migrations" "$WORK/supabase/migrations"

stop_web() {
  if [ -f "$OUT/web.pid" ]; then
    kill -- "-$(cat "$OUT/web.pid")" 2>/dev/null || true
    rm -f "$OUT/web.pid"
  fi
}

if [ "${1:-up}" = down ]; then
  stop_web
  $SB stop --no-backup >/dev/null
  exit 0
fi

if ! docker info >/dev/null 2>&1; then
  nohup dockerd >"$OUT/dockerd.log" 2>&1 &
  for _ in $(seq 20); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi

$SB start -x studio,imgproxy,edge-runtime,logflare,vector,postgres-meta,supavisor,mailpit >"$OUT/supabase.log" 2>&1 \
  || { tail -20 "$OUT/supabase.log"; exit 1; }

# 마이그레이션이 만드는 예약(서버 깨우기·아침 알림)은 운영 주소를 부른다 — 로컬에서는 지운다
docker exec supabase_db_todolight psql -U postgres -qc 'select cron.unschedule(jobid) from cron.job' >/dev/null

eval "$($SB status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
# .env.local을 만들지 않는다 — 개발자의 진짜 설정을 덮으면 안 된다. 환경 변수가 파일보다 먼저다.
export NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY"
export SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
export NEXT_TELEMETRY_DISABLED=1

node scripts/ux-check/seed.mjs
stop_web
yarn -s build >"$OUT/build.log" 2>&1 || { tail -40 "$OUT/build.log"; exit 1; }
setsid nohup yarn -s start -H 127.0.0.1 -p 3000 >"$OUT/web.log" 2>&1 &
echo $! >"$OUT/web.pid"
for _ in $(seq 30); do curl -sfo /dev/null http://127.0.0.1:3000/login && break; sleep 1; done
curl -sfo /dev/null http://127.0.0.1:3000/login || { tail -20 "$OUT/web.log"; exit 1; }
echo "준비됨 http://127.0.0.1:3000"
