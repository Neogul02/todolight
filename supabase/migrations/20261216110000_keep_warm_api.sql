-- 앱(iOS)이 부르는 /api/v1 경로도 깨워 둔다.
--
-- keep-app-warm은 웹 진입 경로(/board · /)만 두드렸다. 앱은 /api/v1/*로 들어오는데, 그쪽이
-- 따로 묶인 함수면 아침 첫 실행마다 잠든 함수를 깨우느라 기다렸다.
-- 토큰 없이 POST하면 인증에서 바로 401이 나온다 — DB도 rate limit도 건드리지 않는다.
-- 도메인을 바꾸면 여기 URL도 고칠 것.
select cron.unschedule('keep-app-warm')
where exists (select 1 from cron.job where jobname = 'keep-app-warm');

select cron.schedule(
  'keep-app-warm',
  '*/5 22,23,0-14 * * *',
  $$
    select net.http_get(url := 'https://todolight.vercel.app/board', timeout_milliseconds := 10000);
    select net.http_get(url := 'https://todolight.vercel.app/', timeout_milliseconds := 10000);
    select net.http_post(
      url := 'https://todolight.vercel.app/api/v1/bootstrap',
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  $$
);
