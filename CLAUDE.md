# todolight — CLAUDE.md

## 프로젝트 개요

조직 단위 공유 투두 보드. 방장이 팀원을 이메일로 초대하고, 수락하면 같은 조직이 된다.
같은 조직의 멤버는 서로의 할 일 목록을 한 화면에서 보고, 남의 할 일을 대신 처리하면서
메모를 남길 수 있다. 모든 변경은 웹소켓으로 실시간 동기화된다.

핵심 흐름: `방장 → 초대 → 수락 → 같은 조직 → 서로의 보드 공유`

## 기술 스택

| 항목 | 버전 |
|------|------|
| Next.js | 16.2.1 (App Router, Turbopack) |
| React | 19.2 |
| TypeScript | 6 |
| TailwindCSS | v4 (`@theme` + CSS 변수 토큰) |
| Supabase | @supabase/ssr ^0.12, @supabase/supabase-js ^2 |
| TanStack Query | v5 |
| Framer Motion | v12 |
| Sonner | 토스트 |
| Zod | 서버 액션 입력 검증 |
| Yarn | 패키지 매니저 |

배포 대상은 Vercel 서버리스. Supabase 프로젝트는 `rscexhqsilstyogzatye` (ap-northeast-2).

## 개발 명령어

```bash
yarn dev    # 개발 서버
yarn build  # 프로덕션 빌드 (타입 체크 포함)
yarn lint   # ESLint
yarn test   # 단위 테스트
scripts/ux-check/stack.sh up && node scripts/ux-check/run.cjs   # 로컬 복제 환경에서 UX 점검
scripts/ios-release.sh check   # iOS 테스트·빌드 (Mac)
node scripts/asc-submit.mjs status   # App Store 심사 상태 (Mac — API 키가 거기 있다)
```

## 환경 변수

```
NEXT_PUBLIC_SUPABASE_URL         Supabase 프로젝트 URL
NEXT_PUBLIC_SUPABASE_ANON_KEY    publishable key (sb_publishable_...)
SUPABASE_SERVICE_ROLE_KEY        secret key (sb_secret_...) — 서버 액션 전용, 절대 클라이언트 노출 금지
NEXT_PUBLIC_SITE_URL             앱 절대 URL
NEXT_PUBLIC_CONTACT_EMAIL        약관·개인정보 처리방침의 문의처 (선택 — 없으면 lib/legal.ts의 기본값)
APNS_KEY_ID / APNS_TEAM_ID       앱 푸시 키 id와 Apple 팀 id (선택 — 없으면 푸시를 안 보낸다)
APNS_KEY                         .p8 키 파일 내용 (줄바꿈은 \\n 글자여도 된다)
APNS_PRODUCTION                  true면 운영 APNs, 아니면 sandbox(Xcode로 직접 설치한 빌드)
CRON_SECRET                      아침 마감 알림 cron 비밀값 — Supabase Vault `cron_secret`과 같은 값
```

## 아키텍처

### 인증

**Next.js 16은 `middleware.ts` 대신 `proxy.ts`를 쓴다. `middleware.ts`를 만들면 충돌 에러가 난다.**

```
proxy.ts                  ← 보호 라우트 세션 검증 (getClaims()로 JWT 로컬 검증)
                             /board /team /me /orgs → 미인증이면 /login?next=... 리다이렉트
app/auth/callback/route.ts ← 메일 링크(PKCE code)를 세션으로 교환하는 자리
app/(app)/layout.tsx      ← 서버 컴포넌트에서 사용자·조직·프로필 로드 후 AppShell에 주입
app/(app)/AppShell.tsx    ← 클라이언트 셸: 헤더, 조직 전환 시트, 아바타 메뉴 시트, 테마 적용
```

- 로그인/회원가입은 `app/login/LoginForm.tsx`에서 `supabase.auth.signInWithPassword()` /
  `signUp()`으로 직접 처리한다. 가입 시 `auth.users` 트리거(`handle_new_user`)가
  `public.profiles` row를 자동 생성한다.
- **비밀번호 재설정**: `/reset`에서 `resetPasswordForEmail()`로 메일 발송 →
  메일 링크가 `/auth/callback?next=/reset/confirm`으로 돌아옴 →
  라우트 핸들러가 `exchangeCodeForSession()`으로 쿠키에 세션을 심음 →
  `/reset/confirm`에서 `updateUser({ password })`.
  **코드 교환은 반드시 서버에서** 한다 — PKCE 검증자가 `@supabase/ssr`의 쿠키에 있다.
  `next` 파라미터는 앱 내부 경로만 받는다(열린 리다이렉트 방지).
  Supabase 대시보드의 **Redirect URLs에 배포 도메인을 등록**해야 링크가 동작한다.
- **서버 액션은 공개 POST 엔드포인트다** — proxy.ts의 페이지 보호가 적용되지 않는다.
  모든 액션은 첫 줄에서 `requireAuth()`를 호출하고, 조직 관련 작업은 추가로
  `requireMembership()` / `requireManager()` / `assertMember()`로 소속·역할을 다시 검사한다.
  새 액션을 만들 때 이 가드를 빠뜨리지 말 것.

### Supabase 클라이언트 4종

| 파일 | 용도 | 키 |
|------|------|----|
| `lib/supabase-admin.ts` | 서버 액션 전용 DB 작업 (RLS 우회) | SERVICE_ROLE / secret |
| `lib/supabase-server.ts` | 서버 컴포넌트·액션의 인증 확인 (`@supabase/ssr`) | ANON |
| `lib/supabase-browser.ts` | 클라이언트 로그인/로그아웃 | ANON |
| `lib/supabase-realtime.ts` | 실시간 채널 전용 싱글턴 | ANON |

`getSupabaseAdmin()`은 지연 생성이다 — 최상위에서 만들면 환경 변수 없는 빌드 단계에서 터진다.

### 라우트 구조

```
app/
├── page.tsx              랜딩 (로그인 상태면 /board로 리다이렉트)
├── login/                로그인·회원가입
├── join/                 초대 코드 입력 · 초대 링크(`/join/<code>`) — 로그인 없이 열린다
├── legal/                이용약관 · 개인정보 처리방침 — **로그인 없이 열려야 한다**
└── (app)/                ← proxy.ts 보호 + AppShell 래핑
    ├── board/            메인 보드 — 멤버별 컬럼 가로 스냅 캐러셀. 앱의 중심 화면
    ├── calendar/ ledger/ 옛 주소 — /board로 리다이렉트만 한다(달력·가계부는 없앴다)
    ├── team/             초대 · 멤버 · 조직 설정(아이콘·이름) · 조직 삭제
    ├── me/               프로필·테마·언어·화면 설정. 저장 버튼 없이 즉시 저장한다
    └── orgs/new/         새 조직 만들기
```

### 서버 액션

`app/actions/_base.ts`의 `wrap()`으로 `ApiResponse<T>` 판별 유니온을 반환한다:

```typescript
export async function fetchXxx(): Promise<ApiResponse<T>> {
  return wrap(async () => {
    const user = await requireAuth()
    ...
  })
}
```

도메인별 파일: `orgs.ts`(조직·멤버·초대) · `todos.ts`(할 일·메모·대신 처리) · `events.ts`(일정) ·
`ledger.ts`(가계부) · `profile.ts`.
`events.ts`·`ledger.ts`는 웹 화면이 없다 — iOS 1.0이 `/api/v1`으로 부르는 동안만 남긴다(아래 「달력·가계부는 없앴다」).

`ApiResponse<T>`는 `{success:true, data} | {success:false, error}` 판별 유니온이라
좁히기가 되려면 `strictNullChecks`가 켜져 있어야 한다 — `tsconfig.json`에서 켜 뒀다.
(`strict`는 꺼져 있고 `strictNullChecks`만 따로 켠 상태)

## DB 스키마

```
profiles        id, email, handle(@아이디, UNIQUE), display_name, avatar_color, avatar_url,
                theme, locale, show_done, show_ledger, show_calendar,
                notify_my_todos, notify_org, notify_team_todos, member_order, deleted_at, created_at
push_devices    token(PK), user_id, platform, updated_at
push_log        id, user_id, kind, ref_id, created_at   — 연달아 고칠 때 알림 묶기
pro_subscriptions user_id(PK), source('apple'|'web'|'grant'), product_id, original_transaction_id(UNIQUE),
                environment, expires_at, updated_at
                — show_avatars 컬럼이 남아 있지만 코드에서는 쓰지 않는다(설정을 없앴다)
                — **id는 더 이상 auth.users를 참조하지 않는다.** 아래 「계정 삭제」 참고
organizations   id, name, owner_id, image_url, created_at
org_members     id, org_id, user_id, role('owner'|'admin'|'member'), joined_at   UNIQUE(org_id,user_id)
org_invites     id, org_id, email(null 가능), invitee_id, invited_by, status('pending'|'accepted'|'declined'|'revoked'),
                created_at, responded_at
                — email·invitee_id 중 하나는 있어야 한다(아이디 초대는 email이 없다)
                — (org_id, lower(email)) · (org_id, invitee_id) WHERE status='pending' 부분 유니크 인덱스
org_invite_links org_id(PK), code(UNIQUE), created_by, created_at, expires_at
todos           id, org_id, owner_id, title, status('todo'|'doing'|'done'), due_date,
                position(double), created_by, given_by, handled_by, owner_seen_at, completed_at, deleted_at,
                created_at, updated_at
todo_notes      id, todo_id, author_id, content, created_at
org_events      id, org_id, title, color, start_date, end_date, created_by,
                created_at, updated_at, deleted_at
                — CHECK (end_date >= start_date)
todo_participants id, todo_id, org_id, user_id, joined_at   UNIQUE(todo_id, user_id)
ledger_entries  id, org_id, payer_id, amount(bigint, 원 단위), title, spent_on(date),
                created_by, deleted_at, created_at, updated_at
                — CHECK (amount > 0 and amount <= 1000000000000)
```

- `todos.owner_id`가 보드에서 어느 컬럼에 놓일지를 결정한다. `created_by`와 다르면
  남이 부탁한 할 일이고, 카드에 **"OOO이 부탁"** 배지가 뜬다 —
  추가할 때 뜬 토스트는 금방 사라지고 부탁한 본인 말고는 아무도 못 보기 때문에,
  "이거 왜 내 목록에 있지"를 카드에서 바로 알 수 있어야 한다.
- `handled_by`가 `owner_id`와 다르면 "남이 대신 처리해 줌" 배지가 뜬다.
- `position`은 double이라 앞/사이에 끼워 넣을 때 뒤 항목들을 다시 쓸 필요가 없다.
- **삭제는 전부 소프트 삭제다.** `deleted_at`만 찍고 행은 남긴다 — 카드 오른쪽 X는 확인 창 없이
  바로 눌리므로 실수해도 되돌릴 수 있어야 한다. 모든 조회에 `.is('deleted_at', null)`를
  빠뜨리지 말 것(부분 인덱스 `todos_org_owner_alive_idx`도 이 조건 기준이다).

### 달력·가계부는 없앴다 — 할 일에 집중한다 (2026-12-18)

사용자 결정: 달력(일정 `org_events`)과 가계부(`ledger_entries`)를 빼고 공유 투두 하나에 집중한다.
웹은 화면·훅·문구를 전부 걷어 냈고, `/board`는 패널 트랙 없이 보드 하나다(`BoardPane`).
iOS는 1.1에서 걷어 낸다.

**남겨 둔 것과 이유:**

- **DB 테이블과 데이터.** 지우면 되돌릴 수 없다. 계정 삭제·조직 삭제 cascade도 그대로 동작한다.
- **`/api/v1/events/*` · `/api/v1/ledger/*`와 그 서버 액션(`events.ts` · `ledger.ts`).**
  App Store에 나가 있는 iOS 1.0이 아직 부른다 — 지우면 1.0 사용자의 화면이 에러로 깨진다.
  1.0 사용자가 충분히 줄면 라우트·액션·`lib/event-colors.ts`·푸시 일정 종류를 함께 지운다.
- `profiles.show_ledger` · `show_calendar` 컬럼과 `updateMyProfile`의 해당 필드 — 1.0이 쓴다.
- `/calendar` · `/ledger` 주소는 `/board`로 리다이렉트한다(북마크·홈 화면 바로가기).
- `DuePicker`의 `anchor` 프롭은 가계부가 쓰던 것이라 지금은 기본값(오늘)만 쓰인다.

### 계정 삭제 — 계정은 지우고 팀의 기록은 남긴다

App Store Review Guideline **5.1.1(v)**: 계정을 만들 수 있는 앱은 **앱 안에서** 계정을 지울 수
있어야 한다(웹으로 링크를 보내는 것도 안 된다). `deleteMyAccount()`(`app/actions/profile.ts`)와
`/me` 맨 아래의 빨간 카드 + 확인 시트가 그 경로다.

**`auth.admin.deleteUser()`를 그냥 부르면 안 된다.** 원래 `profiles.id`가 `auth.users`에서
`on delete cascade`였고, `profiles`에서 다시 줄줄이 이어졌다:

```
auth.users → profiles → organizations(owner_id) → 그 조직의 todos·events·ledger 전부
                      → todos(owner_id, created_by) · todo_notes(author_id)
                      → ledger_entries(payer_id, created_by)
```

즉 한 사람이 탈퇴하면 **그 사람이 만든 조직이 통째로**, 남의 컬럼에 넣어 준 할 일이,
남이 보고 있는 카드의 메모가, 가계부에서 그 사람이 낸 줄까지 사라졌다.
**가계부 합계가 사람이 나갔다고 바뀌면 그건 장부가 아니다.**

그래서 `20260908000000_account_deletion.sql`이 `auth.users → profiles` cascade만 끊고
`profiles.deleted_at`을 더했다. 로그인 수단은 진짜로 지우고, **프로필 행은 묘비로 남긴다** —
이름·이메일·사진만 지운다. 소프트 삭제가 앱 전체의 원칙인 것과 같은 이유다: 되돌릴 수 없는
건 "그 사람의 계정"이지 "팀의 기록"이 아니다.

동작 순서는 **뒤집으면 안 된다**:

1. 방장인 조직 — 남은 사람이 있으면 소유권을 넘긴다(관리자 중 먼저 들어온 사람 → 없으면
   팀원 중 먼저 들어온 사람). `organizations.owner_id`와 `org_members.role` **둘 다** 옮긴다 —
   한쪽만 바꾸면 `is_org_manager`(role을 본다)와 화면(owner_id를 본다)이 어긋난다.
2. 나 혼자인 조직은 조직째로 지운다(cascade가 할 일·일정·가계부를 함께 가져간다).
3. 남은 멤버 행과 내 이메일로 온 초대를 지운다.
4. 프로필을 묘비로 만들고 Storage의 아바타 파일도 실제로 지운다.
5. **마지막에** `auth.users`를 지운다.

`auth.users`를 먼저 지우면 그 뒤가 실패했을 때 로그인도 못 하고 조직에는 방장이 없는,
사람이 손으로 고쳐야만 벗어나는 상태가 된다. 지금 순서에서는 중간에 실패해도 계정이 살아 있어
다시 시도할 수 있다.

묘비의 이름(`errors.deletedUserName`)은 **지우는 사람의 언어로 한 번** 박힌다. 읽을 때
갈아 끼우려면 프로필을 조인하는 모든 자리를 고쳐야 하는데, 탈퇴한 사람 이름이 뜨는 곳은
메모 작성자 정도이고 나머지는 이미 "알 수 없는 멤버" 폴백을 갖고 있다.

### 언어 — 한국어 · 영어 · 일본어 · 중국어(간체)

`lib/locales.ts`의 `LOCALES`가 웹 전체의 기준이다. 일본어 용어는 하나로 고정한다:
할 일 → タスク · 조직 → チーム · 팀원/멤버 → メンバー · 방장 → オーナー · 관리자 → 管理者 ·
마감 → 期限 · 일정 → 予定 · 가계부 → 支出 · 대신 처리 → 代わりに対応 · 넘기기 → 渡す ·
같이하기 → 一緒にやる. 문체는 해요체에 맞춘 です・ます체.
중국어는 **간체 하나**(`zh`, 번체 기기도 간체로 떨어진다). 용어: 할 일 → 待办 · 조직 → 团队 ·
멤버 → 成员 · 방장 → 所有者 · 관리자 → 管理员 · 마감 → 截止 · 일정 → 日程 · 가계부 → 支出 ·
대신 처리 → 代为处理 · 넘기기 → 转交 · 같이하기 → 一起做.

- 문구는 세 곳에 언어별로 나란히 있다 — `messages/*.json`(화면) · `lib/legal.ts`(약관) ·
  `lib/push.ts`의 `pushText`(알림). `lib/messages.test.ts` · `legal.test.ts`가 키·자리표시·
  문단 수가 한국어와 같은지 지킨다. 언어를 더하면 그 테스트가 빠진 곳을 알려 준다.
- 영어 개수 표현은 ICU 복수형(`{count, plural, one {…} other {…}}`)으로 쓴다. 한국어·일본어는 필요 없다.
- 지원하지 않는 브라우저 언어(프랑스어 등)는 **영어**로 떨어진다. 헤더가 아예 없을 때만 한국어.
- 가입 트리거 `handle_new_user`도 받는 언어 목록을 갖고 있다 — 언어를 더하면 같이 고칠 것
  (`20261209124500_handle_new_user_zh.sql`).
- iOS는 `tr("한", "En", "日", "中")` 네 인자 — 하나라도 빠지면 컴파일되지 않는다. 위젯은 `Words.w`가 같은 모양.
- `i18n/request.ts`는 `getTranslations({ locale })`로 **직접 넘긴 언어를 우선**한다(약관 `?lang=`이 쓴다).

### 약관 문서

`lib/legal.ts`가 이용약관·개인정보 처리방침 본문을 갖고 `app/legal/{terms,privacy}`가 그린다.

- **`messages/*.json`에 넣지 않는다.** 저기는 버튼·라벨을 담는 곳이고 이건 문단으로 읽고
  문단으로 고치는 글이다. 무엇보다 두 언어의 문단이 1:1로 붙어 있어야 한쪽만 고치는 사고가 없다.
- **로그인 없이 열려야 한다** — App Store 심사자는 계정을 만들기 전에 개인정보 처리방침 URL을
  열어 본다. `proxy.ts`의 `PROTECTED_PREFIXES`에 `/legal`을 넣지 말 것.
- 들어가는 문이 둘이다: 랜딩 푸터(로그인 전)와 `/me`의 「약관」 카드(로그인 후).
  가입 화면에만 두면 이미 쓰고 있는 사람은 다시 볼 길이 없다.
- 문의처는 `lib/legal.ts`의 `CONTACT_EMAIL`이 기본값을 갖고 `NEXT_PUBLIC_CONTACT_EMAIL`로
  덮는다. **기본값을 코드에 두는 이유**: 환경 변수로만 두면 Vercel에 값을 안 넣은 채
  배포됐을 때 하필 심사자가 계정도 없이 열어 보는 페이지에 빈칸이 뜬다.
- 본문을 고치면 `LEGAL_UPDATED`를 같이 올린다.
- **페이지 안에서 언어를 고른다**(`?lang=ko|en|ja|zh`, 제목 아래 탭). 쿠키는 안 바꾼다 — 문서만 바꿔 보는 것이다.
  iOS 앱은 `AppConfig.legalURL`로 앱 언어를 실어 연다. 안 실으면 Safari 언어로 열린다.

### RLS

`is_org_member(org)` · `is_org_manager(org)` · `shares_org_with(user)` 세 개의
`security definer` 함수로 정책을 쓴다 — `org_members` 정책 안에서 `org_members`를 다시
조회하면 무한 재귀가 나기 때문이다.

**클라이언트 키로는 테이블에 쓰지 못한다**(`20261219001233_lock_direct_writes.sql`). 쓰기는 전부
서버 액션(service_role)이 하고, 클라이언트 키가 하는 건 로그인 · Storage 업로드 · 실시간(SELECT)뿐이다.
쓰기 권한이 열려 있던 동안에는 PostgREST로 서버 액션의 검사를 통째로 건너뛸 수 있었다 — 초대 행의
`org_id`를 바꿔 아무 조직에나 들어가는 것까지. 아래 쓰기 정책은 남아 있지만 권한이 없어 닿지 않는다.
**새 테이블도 클라이언트 쓰기를 열지 말 것**(기본 권한도 회수해 뒀다).

`todos`는 조직 멤버라면 누구나 SELECT/INSERT/UPDATE할 수 있다(대신 처리가 핵심 기능이라
의도된 것). 다만 DELETE만은 주인 본인이나 방장으로 제한한다.

**정책 안의 `auth.uid()`·`auth.jwt()`는 반드시 `(select ...)`로 감싼다.** 그냥 쓰면
Postgres가 **검사하는 행마다** 다시 부르고, 감싸면 InitPlan이 되어 문장당 한 번만 평가된다
(`20260908115503_rls_initplan.sql`이 19곳을 고쳤다).

이게 실제로 아픈 자리는 **서버 액션이 아니라 실시간이다.** 서버 액션은 service role로 RLS를
우회하지만, `board-{orgId}` 채널의 변경 브로드캐스트는 **구독자마다, 행마다** RLS를 다시
판정한다 — 한 조직에 붙은 사람이 늘수록 그 비용이 그대로 곱해진다.

`org_invites`의 이메일 비교는 서브쿼리를 **`(select auth.jwt())` 모양 그대로** 둬야 한다.
`(select auth.jwt() ->> 'email')`도 의미상 InitPlan이지만 Supabase 린터가 그 모양만 인정한다.

세 헬퍼 함수(`is_org_member` 등)가 `anon`·`authenticated`에게 EXECUTE 가능한 것은
**의도된 것이다.** RLS 정책 식은 조회하는 사용자 권한으로 평가되므로 권한을 회수하면 정책
자체가 "permission denied for function"으로 터진다. 세 함수 모두 `auth.uid()` 기준이라
호출자 자신에 대한 답만 돌려준다(린터가 경고하지만 회수하지 말 것).

### 보드 조회를 유계로 — 미완료는 전부, 완료는 최근 20개 + 개수

`fetchOrgTodos`는 조직의 **모든** 미삭제 할 일과 **모든** 메모를 읽었다. 완료한 할 일은
영원히 쌓이기만 하므로 이 조회는 무한히 커진다 — 보드를 열 때마다, invalidate될 때마다.
실측(2026-09-08): 살아 있는 127건 중 **미완료는 18건**. 나머지 109건이 매번 실려 오지만
화면에는 사람당 3개만 펼쳐져 있었다.

지금은 `fetch_org_board(p_org, p_actor, p_done_limit)` **한 번**이 답한다
(예전엔 멤버 검사·할 일·메모·참여자 네 요청을 병렬로 보냈다):

- **미완료는 전부 준다.** "지금 해야 할 일"이라 사람이 감당할 만큼만 쌓여 자연히 유계이고,
  컬럼 정렬(지난 마감 → 오늘 → 나중 → 마감 없음)이 전체를 봐야 성립한다.
  **여기에 상한을 걸면 안 된다** — 20번째 밖에 있는 지난 마감이 화면에서 사라진다.
- **완료는 주인별 최근 20개**(`BOARD_DONE_LIMIT`). 그보다 오래된 것은 `done_totals`의
  개수로만 온다. 보드는 원래 완료를 3개만 펼치고 나머지를 "+N개 더 보기"로 접고 있었다.
- 메모·참여자는 **돌려주는 할 일의 것만.**

**접힌 것과 안 받아 온 것을 한 버튼에 섞지 말 것.** "+N개 더 보기"는 이미 받아 둔 것만
세고(누르면 그 자리에서 펼쳐진다), 서버가 안 보낸 옛날 완료는 눌리지 않는 한 줄로
사실만 적는다(`olderDoneNotLoaded`). 더해서 한 버튼에 적으면 눌러도 그만큼 안 나온다.

`done_totals`는 `todos` 캐시가 아니라 **옆 키**(`boardKeys.doneTotals`)에 넣는다 —
`todos` 캐시는 `Todo[]`여야 한다. 실시간 병합(`useBoardRealtime`)과 낙관적 반영
(`useTodoMutations`)이 전부 그 배열을 직접 주무르고 있어서, 값 하나 때문에 객체로 바꾸면
앱에서 제일 예민한 코드가 통째로 흔들린다. `useOrgTodos`가 한 응답을 두 캐시로 나눠 담고
`useOrgDoneTotals`는 읽기만 한다(`enabled: false`여도 캐시는 구독하므로 다시 그려진다).

### 검색 · 자주 하는 일 — 보드 캐시가 아니라 서버에 묻는다

보드는 완료를 주인별 최근 20개만 받아 오므로(위 절) 캐시를 거르면 "예전에 누가 했던 일"이 안 나온다.
둘 다 서버 액션이 직접 읽는다. DB는 건드리지 않았다(마이그레이션 없음).

- **검색**(`searchTodos`, `app/(app)/SearchSheet.tsx`) — 끝낸 일까지 제목·메모에서 찾는다.
  최근에 바뀐 순 50개. 사람 칩으로 좁히고, 사람만 고르면 그 사람이 최근에 한 일이 나온다.
  **검색어를 `.or()`에 넣지 않는다** — PostgREST 필터 문법(쉼표·괄호)과 섞이면 쿼리가 깨진다.
  제목·메모를 따로 찾아 합치고, `ilike`의 `%`·`_`는 이스케이프한다.
- 문은 **하단 알약의 구분선 오른쪽, 프로필 옆**이다. 프로필처럼 패널이 아니라 시트를 열어서
  활성 판이 붙지 않는다. PC는 ⌘K / Ctrl+K, 입력칸 밖에서 `/`.
- **자주 하는 일**(`fetchFrequentTodos`, `lib/frequent-todos.ts`) — 최근 90일 동안 같은 제목으로
  **3번 이상 끝낸** 일(사용자와 정한 값). 비슷한 말은 묶지 않는다 — 띄어쓰기·대소문자·끝 문장부호만
  무시한다. 엉뚱하게 묶인 추천은 한 번 보면 다시 안 본다.
- 추천은 컬럼 추가 칸에 포커스가 있을 때 **목록 위에 덮어서** 뜬다 — 추가 칸은 높이가 변하지
  않아야 한다(「추가 칸」 주석). 칩을 누르면 바로 맨 위에 추가된다. 남의 컬럼에서는 그 사람의
  자주 하는 일이 뜨고, 지금 남아 있는 일은 뺀다.

### 동시 요청과 원자성 — supabase-js에는 트랜잭션이 없다

`.from(...).insert()`는 하나하나가 별개의 HTTP 요청이다. 서버 액션이 두 문장을 연달아 보내면
**그 사이에서 죽었을 때 절반만 반영된 상태가 남는다.** 서버리스라 그 사이에 인스턴스가
끝나는 것으로 충분하다. 그래서 여러 문장이 함께 성립해야 하는 작업은 plpgsql 함수 하나로
옮겼다 — 함수 하나가 곧 트랜잭션 하나다(`20260908115831_atomic_org_ops.sql`).

| 함수 | 원자화한 것 | 왕복 |
|------|------------|------|
| `create_org_with_owner` | 조직 행 + 방장 멤버 행 | 2→1 |
| `transfer_org_ownership` | `organizations.owner_id` + 두 사람의 `org_members.role` | 3→1 |
| `delete_org` | 방장 확인 + 삭제(cascade) | 2→1 |
| `insert_todo_at_top` | 맨 위 `position` 계산 + 삽입 | 2→1 |

- **`actor`를 파라미터로 받는다.** 서버 액션은 service role로 부르므로 함수 안에서
  `auth.uid()`를 읽으면 NULL이다. 대신 `requireAuth()`가 확인한 id를 넘긴다 — 그래서 이
  함수들은 **클라이언트가 직접 부를 수 있으면 안 된다**(아무 actor나 적으면 권한 상승이다).
  마이그레이션 끝에서 `anon`·`authenticated`의 EXECUTE를 회수하고 `service_role`에만 준다.
  **새 RPC를 만들 때 이 회수를 빠뜨리지 말 것** — PostgREST는 public 스키마 함수를 그대로
  `/rest/v1/rpc/<name>`으로 노출한다.
- 권한·상태 검사는 **함수 안에서** 한다. TS에서 "내가 방장인가"를 확인하고 다음 문장으로
  갱신을 보내면 그 사이에 다른 이양·삭제가 끼어든다. 조직 행을 `for update`로 잡은 채
  검사하고 갱신해야 그 틈이 없다. 대신 에러가 문자열로 올라오므로 `orgRpcError()`가
  `NOT_OWNER` 같은 코드를 해요체 문구로 옮긴다.
- `transfer_org_ownership`은 **새 방장을 먼저 올리고** 옛 방장을 내린다. 순서를 뒤집으면
  그 사이에 이 조직을 보는 트랜잭션에 방장이 하나도 없는 상태가 보인다.
- `insert_todo_at_top`은 컬럼(조직 × 주인) 단위 `pg_advisory_xact_lock`으로 **같은 컬럼에
  들어오는 삽입만** 줄 세운다. 예전에는 "맨 위 position 읽기 → insert"가 왕복 두 번이라
  두 사람이 같은 컬럼에 동시에 넣으면 같은 position으로 저장됐다. 지금은 정렬 동점이
  `created_at`으로 갈려서 티가 안 나지만, `position`이 double인 이유가 "사이에 끼워 넣기"라
  값이 겹치기 시작하면 앞으로 만들 드래그 정렬이 그 위에서 곧바로 무너진다.

### 조직 소유권 이양과 삭제

`/team`에서 방장만 할 수 있다. 이 둘이 없을 때 **방장은 조직에서 나갈 수도 조직을 없앨 수도
없었다** — `removeMember`가 `cannotRemoveOwner`로 막기만 하고 넘길 방법을 주지 않아서,
잘못 만든 조직 하나를 없애려면 계정을 통째로 지우는 수밖에 없었다.

- **이양하면 물러난 방장은 관리자로 남는다.** 팀원으로 떨어뜨리면 방금까지 조직을 운영하던
  사람이 초대 한 번 못 보내게 되는데, 그건 이양이 아니라 강등이다.
- 이양·삭제 둘 다 시트 안에서 **한 번 더 묻는다**(`confirmKick`과 같은 패턴).
  넘기고 나면 되돌릴 권한이 나에게 없고, 삭제는 아예 되돌릴 수 없다.
- 삭제 시트는 **조직 아이콘과 이름을 보여 준다** — 조직 여러 개를 오가는 사람은 지금 어느
  조직에 서 있는지 헷갈릴 수 있다. 그리고 "무엇이 사라지는지"와 "다른 멤버는 어떻게 되는지"를
  적는다. "정말 삭제할까요?"만 묻는 창은 누르는 사람이 이미 아는 것만 되풀이한다.
- **조직 삭제는 이 앱에서 유일하게 소프트 삭제가 아니다.** 소프트 삭제는 "확인 없이 바로
  누르되 되돌릴 수 있게" 하려는 장치인데 조직 삭제는 확인을 두 단계 거치므로 실수로 눌릴 일이
  없고, 반대로 남겨 두면 모든 조회에 "지워진 조직 제외"가 붙어 한 번만 빠뜨려도 지운 조직이
  목록에 다시 나타난다.
- 지우고 나면 `['my-orgs']`만 invalidate하면 된다 — `useActiveOrg`가 남은 조직의 첫 번째로
  알아서 떨어진다(`stored && orgIds.includes(stored) ? stored : orgIds[0]`). 어디로 갈지
  직접 고르지 않는다.

### /api/v1 — 네이티브 앱이 같은 서버 액션을 쓴다

iOS 앱(`ios/`)은 백엔드를 새로 만들지 않는다. 서버 액션을 그대로 두고
그 위에 얇은 어댑터만 얹는다. 열쇠는 **`getAuthUser()` 한 함수**다.

- 웹은 `@supabase/ssr` 쿠키로, 앱은 `Authorization: Bearer <access_token>`으로 온다.
  `getAuthUser()`가 두 경로를 다 보므로 **액션 42개가 전부 그대로 앱에서도 동작한다** —
  가드도 zod 검증도 `position` 계산도 다시 만들지 않는다.
- **Bearer가 쿠키보다 먼저다.** 웹 요청에는 Authorization 헤더가 실릴 일이 없어 웹 동작은
  바뀌지 않고, 앱 요청에는 쿠키가 없어 서로 섞이지 않는다. 헤더는 브라우저가 교차 출처로
  자동으로 싣지 않으므로 CSRF 표면도 넓어지지 않는다.
- **JWT 공개 키는 빌드 때 받아 둔다**(`next.config.mjs` → `SUPABASE_JWKS` → `lib/supabase-jwks.ts`).
  SDK는 키를 10분만 들고 있어서 깨어난 인스턴스마다 첫 요청이 키 받기(0.2~0.6초)를 기다렸다.
  `kid`가 안 맞으면(키를 돌렸으면) SDK가 예전처럼 받아 온다 — `getClaims` 세 곳에 `jwks`를 넘길 것.
- **`getUser(jwt)`가 아니라 `getClaims(jwt)`**(`lib/supabase-bearer.ts`). 이 프로젝트의 JWT는
  ES256 비대칭 키라 JWKS로 **로컬 검증**된다 — `getUser`는 요청마다 Supabase Auth로 왕복이
  붙어서, 잠금화면 위젯 갱신처럼 짧게 여러 번 부르는 경로에서 그게 그대로 지연이 된다.

어댑터(`lib/api-v1.ts`의 `apiRoute`)는 세 줄이어야 한다:

```ts
export const POST = apiRoute<{ todoId: string; status: TodoStatus }>(b =>
  setTodoStatus(b.todoId, b.status)
);
```

- **어댑터가 두꺼워지면 웹과 앱의 규칙이 갈라지기 시작한 것이다.** 그때는 여기가 아니라
  액션을 고친다.
- 조회도 전부 **POST**다. `/api/v1` 전체가 한 모양이면 Swift 클라이언트가 메서드 분기 없이
  한 함수로 끝난다.
- 응답은 `ApiResponse<T>` 그대로, 업무 오류도 **HTTP 200**이다(웹이 이미 그렇다).
  Swift 디코더가 상태 코드만 보면 에러를 통째로 놓치므로 반드시 판별 유니온으로 읽을 것.
- **예외는 미인증 401 하나.** 그건 업무 오류가 아니라 "토큰을 다시 받아 오라"는 신호라
  앱이 상태 코드로 알아채야 한다. 액션이 던지는 문구를 문자열로 맞춰 보면 로케일마다
  깨지므로, `apiRoute`가 액션에 넘기기 **전에** `getAuthUser()`로 직접 확인한다.
  액션 안의 `requireAuth()`는 그대로 둔다 — 요청 범위 캐시라 두 번째 확인은 공짜이고,
  어댑터를 안 거치는 웹 경로에서는 그게 유일한 방어선이다.
- 에러 문구의 언어는 `Accept-Language`가 정한다(`getActionT()` → `negotiate-locale`).
  쿠키가 없어도 동작한다 — 앱은 이 헤더만 보내면 된다.
- **429는 계정 단위 분당 120회**(`20260908130018_api_rate_limit.sql`). 서버리스는 요청마다
  다른 인스턴스에서 돌 수 있어 프로세스 메모리로는 아무것도 셀 수 없다 — Redis를 새로 붙이는
  대신 이미 있는 Postgres에 고정 창을 둔다. **제한 조회가 실패하면 통과시킨다**(fail-open):
  실패하는 건 DB가 아플 때인데 그때 API를 통째로 닫으면 장애가 몇 배가 된다.
  인증은 그 위에서 이미 끝났으므로 열어 줘도 남의 데이터로는 못 간다.
  **세는 건 응답 뒤(`after`)다.** 요청마다 이 RPC를 먼저 기다리면 왕복 0.3초(느리면 1.2초)가
  붙었다. 넘었다는 답이 오면 그 인스턴스가 창이 끝날 때까지 기억해 다음 요청부터 429를 준다.
- 미인증 경로는 **DB를 건드리지 않는다** — 토큰 검증이 JWKS 로컬이라, 토큰 없이 두들기는
  요청이 DB까지 내려가지 않는다. rate limit을 인증 뒤에 둬도 구멍이 되지 않는 이유다.

**엔드포인트 표와 계약은 `docs/api-v1.md`에 있다 — Swift 모델의 근거는 그 문서 하나여야 한다.**
엔드포인트를 더하면 그 표에도 줄을 더할 것(라우트와 문서가 1:1인지 대조할 수 있어야 한다).

### 초대는 메일로 가지 않는다 — 그 사실을 화면이 말한다

`inviteMember`는 `org_invites` 행만 만든다. 초대받은 사람은 **앱을 열 때** 아바타 메뉴에서
초대장을 본다. 이미 쓰고 있는 사람에게는 충분하지만, **아직 가입도 안 한 사람은 알려 주지
않으면 영영 모른다** — "방장 → 초대 → 수락 → 같은 조직"이 앱의 전부인데 그 한 칸이 사람
손에 달려 있다.

그래서 그 사실을 숨기지 않고 화면에 올린다:

- `inviteMember`와 `fetchOrgInvites`가 `registered`(이 이메일로 가입한 계정이 있는지)를
  함께 준다. `inviteMember`는 "이미 멤버인가"를 보려고 `profiles`를 **이미 읽고 있었다** —
  그 조회에서 나오는 사실을 버리지 않을 뿐이라 추가 비용이 없다.
- 초대 카드는 보내기 **전에** "초대 메일은 따로 가지 않아요"라고 적는다. 보내고 나서 알면 늦다.
- 대기 목록에서 **미가입인 줄에만** "알려 주기" 버튼이 뜬다. 모든 줄에 달면 정작 손이
  필요한 줄이 묻힌다. 누르면 `navigator.share`(iOS Safari에 있다 — 카카오톡·문자로 바로
  넘어간다), 없으면 클립보드로 떨어진다.
- **조직이 0개인 화면은 초대가 와 있으면 강조를 뒤집는다**(웹 `BoardPane` · iOS `NoOrgView`) —
  초대받고 막 가입한 사람에게 "조직 만들기"가 주 버튼이면 초대를 두고 빈 조직을 새로 만든다.
- **공유 링크에 이메일을 싣지 않는다.** 주소창·브라우저 기록에 남을 이유가 없고, 문구에
  "이 주소로 가입하세요"라고 이미 적혀 있다.
- **@아이디로도 초대한다**(`profiles.handle`, `lib/handle.ts`). 애플 로그인은 이메일을 릴레이 주소로
  가려서 이메일 초대가 닿지 않고, 표시 이름은 겹치고 바뀌어 누구에게 보낼지 정할 수 없다.
  초대 칸 하나가 둘 다 받는다(가운데 `@`가 있으면 이메일). 아이디는 **정확히 일치할 때만** 찾는다 —
  부분 검색을 두면 사람 목록을 훑는 길이 된다. 초대 권한은 이메일과 같다(방장·관리자).
  아이디 초대의 응답은 `email` 칸에 `@아이디`를 싣는다 — iOS 1.0·1.1이 그 칸을 문자열로 읽어서,
  비우면 초대 목록이 통째로 안 뜬다. 가입할 때 아이디를 같이 받고(트리거가 넣되 실패해도 가입은 된다),
  없으면 로그인 뒤 「아이디 정하기」를 띄운다(웹 `HandleSheet` · iOS `HandleSheet`, 「나중에」로 넘길 수 있다). 탈퇴하면 아이디는 풀린다.
- 가입 여부를 알려 주는 것이 계정 열거가 되지 않는 이유: 답하는 대상이 **방장이 직접 적어
  넣은 초대장의 주소**뿐이다. 임의의 이메일을 넣어 캐낼 수 있는 경로가 아니다.
  탈퇴한 사람은 `profiles.email`이 null이라 걸리지 않는다 — 계정이 없는 게 맞다.

### 초대 링크·코드 — 받은 사람이 바로 들어온다

`/join/<code>` 링크와 손으로 치는 코드(`ABCD-2345`)는 **같은 값 하나**다(`org_invite_links`, `lib/invite-code.ts`).
상대의 이메일·아이디를 몰라도 되고, 아직 가입 안 한 사람도 그 링크로 가입하고 돌아와 「참여하기」 한 번이면 끝난다.

- 조직마다 살아 있는 코드는 하나, 7일. 「새로 만들기」는 옛 코드를 그 자리에서 죽인다.
  **멤버를 내보내면 코드도 끈다**(`removeMember`) — 내보낸 사람이 링크로 되돌아온다.
- 코드는 초대 권한 그 자체라 방장·관리자에게만 보인다. 표에는 RLS 정책이 없다(service_role만 읽는다).
- 들어가기는 `join_org_by_code` RPC 한 트랜잭션이다 — 무료 인원(5명)·조직 수(3개) 확인과 가입을 나누면
  마지막 한 자리에 여럿이 동시에 들어온다. 따로 받아 둔 초대장이 있으면 같이 수락 처리한다.
- `/join`은 **로그인 없이 열린다.** `proxy.ts`에는 matcher에만 있고 `PROTECTED_PREFIXES`에는 없다(세션 갱신만).
  로그인 없는 읽기(`readInvitePreview`)는 서버 액션이 아니라 `lib/invite-link.ts`에 둔다.
- 링크를 연 것만으로 들어가게 하지 말 것. 「참여하기」를 눌러야 한다.
- iOS는 `/join/<code>`를 유니버설 링크로 받는다(`JoinRequest` → `JoinView`). 짝은 `app/.well-known/apple-app-site-association`과
  `project.yml`의 associated-domains — **도메인을 바꾸면 둘 다 고칠 것.** 로그인 전에 눌렀으면 로그인 뒤 이어진다.
- 만들기와 보내기 버튼을 합치지 말 것 — `navigator.share`는 손가락이 닿은 직후에만 열린다.

### 알림 — 앱 푸시(APNs)

`lib/push.ts`의 `notify()` 하나가 보낸다 — SDK 없이 ES256 JWT + HTTP/2. 키 환경 변수
(`APNS_KEY_ID` · `APNS_TEAM_ID` · `APNS_KEY`, 운영은 `APNS_PRODUCTION=true`)가 없으면 조용히
아무것도 안 보낸다. Discord 웹훅은 걷어 냈다(`20261123092443_drop_discord.sql`).

- **알림 실패가 본래 작업을 되돌리면 안 되고, 응답을 막지 않는다** — 액션은 늘
  `after(() => notify(...))`로 부르고, `notify`는 throw하지 않는다.
- **행동한 사람은 받는 사람에서 늘 빠진다.** 받는 사람의 언어(`profiles.locale`)로 쓴다.
- 종류 15가지와 문구는 `pushText()` 한 곳에 있다(문구는 사용자와 확정한 표 그대로 —
  `lib/push.test.ts`가 지킨다). 묶음 세 개(`profiles.notify_my_todos` · `notify_org` ·
  `notify_team_todos`, 마지막은 기본 끔)로 켜고 끈다. 초대·방장 이양은 끌 수 없다.
- 같은 할 일을 연달아 고치면 `push_log`로 5분에 한 번만 보낸다(서버리스라 메모리로는 못 센다).
- 기기 토큰은 `push_devices`(토큰이 기본 키 — 다른 계정이 같은 폰에 로그인하면 주인이
  바뀐다). 로그아웃할 때 앱이 먼저 지운다. 서버가 지우는 건 410과 400 `BadDeviceToken`뿐이다 —
  **400을 통째로 지우면** `BadTopic`처럼 설정 탓인 거절에 모든 토큰이 한꺼번에 사라진다.
  `BadDeviceToken`은 반대쪽 환경(sandbox↔운영)으로 한 번 더 보내 보고 거기서도 거절될 때만 지운다 —
  Xcode 빌드 토큰과 App Store 빌드 토큰이 섞여 있어도 둘 다 받고, `APNS_PRODUCTION`을 빠뜨려도 토큰이 안 날아간다.
- 아침 9시 오늘 마감은 pg_cron `push-morning-digest` → `/api/cron/digest`(Vault
  `cron_secret` = 환경 변수 `CRON_SECRET`). **도메인을 바꾸면 그 잡의 URL도 고칠 것.**
- 위젯은 **할 일 체크 줄만** 위에서부터 그린다 — 「N개 남음」·조직 이름 머리줄도, 마감 날짜도
  없다. 작은 칸에서 그 글자들이 제목 자리를 먹었다. 동그라미 잠금화면은 숫자 하나.
  날짜를 안 그리므로 자정 갱신도 없다(타임라인 한 장, 갱신은 앱의 `reloadAllTimelines`만).
- 잠금화면 위젯 칸은 iOS가 정한다(직사각형이 최대). 그 칸은 `ViewThatFits`로 들어가는 가장 큰 글자로 채운다.
  **그보다 크게는 라이브 액티비티**(`LiveActivity/` · 위젯 `MyTodosLiveActivity`) — 설정의 「잠금화면에 크게 띄우기」로 켜고,
  위젯과 같은 스냅숏을 그린다. 서버 푸시로 고치지 않는다(앱이 스냅숏을 쓸 때·줄을 눌러 끝낼 때만 바뀐다). 8시간 뒤 iOS가 내린다.
  줄 버튼은 `LiveActivityIntent`라 앱 프로세스에서 돈다 — `ActivityActions`가 타깃마다 따로 있는 이유다.
  켜는 곳을 아무도 몰라서 앱 첫 화면이 **기기당 한 번** 팝업으로 안내한다(`LockScreenTipSheet`). 할 일이 없거나 적는 중이면 미룬다.
- 위젯 타깃은 `AppConfig.swift`·`SharedAuth.swift`를 같이 컴파일한다 — 그 두 파일에서 앱 전용 타입(`AppLang` 등)을
  부르면 위젯 빌드가 깨진다. 약관 주소(`legalURL`)가 `Lang.swift`의 extension에 있는 이유다.
- iOS는 로그인한 뒤에 권한을 묻는다(`Push.start()`). 알림을 누르면 그 조직으로 가고,
  일정 알림은 달력, 초대는 메뉴를 연다(`BoardView.openFromPush`).

### todolight Pro — 사람이 아니라 방장이 사서 조직이 쓴다

무료 조직은 **멤버 + 대기 중 초대 5명**까지(`FREE_ORG_SEATS`). 방장이 Pro면 그 사람이 방장인 조직은
제한이 없다. 대기 중 초대까지 세는 이유: 초대를 쌓아 두고 나중에 받게 하는 우회를 막는다.
구독이 끝나도 이미 있는 멤버는 그대로다 — 새 초대만 막힌다.

**무료로 속할 수 있는 조직은 3개**(`FREE_ORG_LIMIT`) — 만든 것과 초대받아 들어간 것을 합쳐 센다.
인원 제한과 달리 **그 사람 자신의** Pro를 본다(조직에 들어가는 건 그 사람이다). `createOrg`와
`respondToInvite`(수락)가 `canJoinAnotherOrg()`로 막고, 꽉 차도 초대는 거절하지 않고 남겨 둔다 —
Pro로 올리거나 다른 조직에서 나오면 그대로 받을 수 있게. 새 조직 화면(웹·iOS)은 `billing/me`의
`orgLimit`·`orgsUsed`로 폼 대신 안내를 먼저 띄운다. 이미 3개를 넘게 가진 사람도 그대로 둔다.

- **Pro인지는 서버의 `pro_subscriptions` 한 표가 답한다**(쓰기는 service_role만). 앱이 StoreKit만
  보고 판정하면 웹에서 결제한 사람이 앱에서 무료로 보인다. `source`는 `apple`·`web`·`grant`(운영자가 준 것)이고 웹 결제는
  아직 없다 — 붙일 때 결제대행사 웹훅이 같은 표에 쓰면 된다.
- 상품은 `com.neogul02.todolight.pro.{monthly,quarterly,halfyear,yearly}`($0.99 / $1.99 / $2.99 / $4.99 —
  간단한 앱이라 싸게, 길게 살수록 크게 깎는다).
  `lib/pro.ts`의 `PRO_PRODUCT_IDS`와 iOS `ProStore.productIDs`가 같아야 한다. 할인율은 iOS가
  가격에서 계산한다 — App Store Connect에서 가격을 바꿔도 문구가 따라간다.
- **Apple JWS는 루트를 Apple Root CA - G3 지문으로 고정해 검증한다**(`verifyAppleJws`). 실려 온
  루트를 믿으면 누구나 자기 인증서로 서명해 Pro가 된다. Xcode 로컬 거래(`environment: "Xcode"`)는
  개발 서버에서만 받는다.
- 구매할 때 `appAccountToken`에 **사용자 id**를 심고, 서버는 토큰과 요청자가 같을 때만 반영한다 —
  같은 Apple ID로 다른 계정에 로그인해도 구독은 산 계정에만 붙는다.
- **만료일은 늘기만 한다**(`applyAppleTransaction`). 서버 알림은 순서가 보장되지 않아 늦게 온 옛 갱신분이
  새 만료일을 덮을 수 있고, 운영자가 준 더 긴 `grant`도 구매 하나로 줄면 안 된다. 앞당기는 건 같은 구독의 환불·취소뿐.
- 앱은 서버가 받아 줬을 때만 `Transaction.finish()`한다. 실패하면 다음 실행 때 다시 온다.
  App Store 서버 알림 V2(`/api/billing/apple-notifications`)가 갱신·환불을 따로 알려 준다.
- **iOS 앱에는 웹 결제 링크·가격을 띄우지 않는다**(Guideline 3.1.1). 웹은 Apple 규정 밖이다.
- 로컬 결제 시험은 Xcode ⌘R — 스킴에 `Pro.storekit`이 물려 있다(시뮬레이터에 .app만 올리면 상품이 안 뜬다).

### 실시간

`lib/supabase-realtime.ts` 싱글턴 클라이언트로 채널을 만든다.

**웹소켓은 쿠키로 인증되지 않는다.** HTTP 요청은 브라우저가 세션 쿠키를 자동으로 붙이지만
웹소켓은 별개 연결이라 JWT를 명시로 넘겨야 한다. 한때 publishable 키만 들고 붙어서 서버
입장에서 이 연결이 늘 익명(anon)이었고, `todos`의 RLS(`is_org_member(org_id)`)를 통과하지
못해 **아무 행도 오지 않았다** — 실시간이 죽은 채로 `useOrgBoard`의 staleTime 30초와
포커스 재조회가 그걸 가려서, 창을 다시 클릭할 때 맞춰지는 걸 실시간이라고 믿고 있었다.

그래서 `setAuth()`를 로그인 시점에 부르지 않고 **`accessToken` 콜백**을 준다 —
realtime-js가 하트비트마다 토큰을 다시 물어본다. 로그인·갱신 시점을 붙잡아 `setAuth()`를
다시 부르는 방식은 한 번이라도 놓치면(1시간 뒤 갱신) 그때부터 조용해지는데, 이 방식엔
그 실패 모드가 없다. 로그아웃 상태에서는 publishable 키로 떨어진다 — `null`이나 빈
문자열을 주면 서버가 잘못된 토큰으로 보고 채널을 끊는다.

이 클라이언트에는 `persistSession: false`를 준다. 채널 전용인데 세션까지 저장하게 두면
로그인을 담당하는 `@supabase/ssr` 클라이언트와 같은 저장소를 두고 다툰다.

채널은 둘이다:

- `board-{orgId}` — `todos` 변경을 `org_id` 필터로 구독. INSERT/UPDATE는 TanStack Query
  캐시에 직접 병합하고, `todo_notes` 변경은 작성자 이름 조인이 필요해서 invalidate로 처리한다.
  **소프트 삭제는 DELETE가 아니라 `deleted_at`을 채우는 UPDATE로 오므로**, 병합 전에
  `row.deleted_at`을 보고 캐시에서 걷어낸다.
- `presence-{orgId}` — 접속자 표시용 Presence

`todos` / `todo_notes`는 `replica identity full` + `supabase_realtime` publication에 등록되어 있다.

## 모바일 레이아웃 (iPhone 15 Pro / 16 Pro 우선)

기준 뷰포트는 **393×852**(15 Pro)와 **402×874**(16 Pro). 데스크톱은 `sm:`(640px) 이상에서 갈라진다.

### 셸 구조 — 매일 보는 화면은 보드 하나다

```
보드   헤더 없음(PC·폰 같다) — 검색과 프로필이 하단 탭바 알약 하나에 있다
       (팀·설정·새 조직은 평범한 상단 바를 쓴다: [←] [조직] ... [아바타●])

본문   app-viewport 안의 보드(BoardPane)
```

- 예전엔 보드 · 달력 · 가계부 세 패널을 한 트랙에 세우고 `?view=`로 오갔다(`ViewPager`).
  달력·가계부를 없애면서(2026-12-18) 트랙·`?view=`·`goToView`도 같이 걷어 냈다.
- 조직 단위로 하나뿐이어야 하는 것(`useBoardRealtime` · `useOrgPresence` · 대신 처리·넘기기 시트)은
  **`BoardPane`이 갖는다.** 조직이 하나도 없을 때의 안내도 거기 있다.
- iOS는 앱이 비켜 있으면(`scenePhase != .active`) 흐린 판 + 로고로 덮는다(`PrivacyCover`) —
  앱 전환기 스냅샷에 팀의 할 일이 남지 않게.
- iOS는 조직 목록도 캐시로 먼저 그린다 — 서버가 잠들어 있으면 앱을 열 때마다 몇 초씩 회색 상자였다.
- iOS는 앱을 열고 **처음 한 번은 `/api/v1/bootstrap` 하나로** 조직 목록·초대·프로필·보드·멤버를 받는다
  (`LaunchBootstrap`). 요청 다섯 개가 잠든 서버를 여러 번 깨웠다. 그 뒤의 새로고침은 예전 경로다.

**시트는 `document.body`로 포털한다**(`BottomSheet`). `position: fixed`는 조상에 `transform`이
있으면 뷰포트가 아니라 **그 조상** 기준으로 배치된다 — 라우트 전환 페이드 같은 transform 안에서
열면 시트가 엉뚱한 자리에 놓인다.

**멤버 칩은 보드 뷰에서 늘 띄운다.** 멤버가 늘수록 원하는 사람까지 좌우로 미는 손이
많아지는데 칩을 누르면 한 번에 간다 — 칩이 값을 하는 건 오히려 사람이 많을 때다.
한때 "둘 이하면 감춘다"로 둔 적이 있는데, 아껴지는 44px보다 목적지로 바로 가는 쪽이 크다.

**멤버 순서는 사람마다 따로다**(`profiles.member_order`, 조직별). 나는 늘 맨 앞, 그다음은 내가 정한 순서,
처음 보는 사람은 이름순으로 끝(`lib/member-order.ts` · iOS `BoardStore.order` — 같은 규칙이어야 한다).
보드·팀·검색·넘기기가 같은 순서를 본다. 바꾸는 곳은 둘: 조직 화면 멤버 카드의 「순서 바꾸기」(PC·폰)와
보드 칩 꾹 누르기(폰). 칩만 있을 때는 아무도 몰랐다.

**프로필(아바타) 시트 하나에 다 모여 있다** — 받은 초대 → 조직 전환 → 관리(팀·내 설정) →
로그아웃. 헤더 왼쪽의 조직 이름은 누르면 보드로 가는 링크이고, 조직은 안 바뀐다.
조직을 바꾸는 곳과 초대를 받는 곳이 같아야 "어디서 하더라"가 없다.
시트를 밖에서 열려면 `useApp()`의 `openMenu`를 쓴다.

**들어가는 문은 화면마다 정확히 하나다.** PC와 팀·설정 화면에서는 상단 바 오른쪽 아바타,
모바일 보드에서는 **하단 탭바 알약의 마지막 칸**이다. 둘 다 띄우면 아바타가 두 개 보인다.

대기 중인 초대가 있으면 아바타에 **작은 빨간 점**만 띄운다(숫자 배지는 시끄럽다).
수락하면 그 조직으로 바로 전환하고 시트를 닫는다.

**대시보드는 없앴다**(2026-11-23). PC에서 보드(가로 컬럼)와 거의 같은 화면이었다 — 둘 중
하나만 둔다. 보드 하나가 폰·PC 모두의 할 일 화면이다.
**보드 조회는 유계다.** `fetchOrgTodos`는 `fetch_org_board` RPC 한 번으로 할 일·메모·참여자·
주인별 완료 총 개수를 받는다 — 「보드 조회를 유계로」 절 참고.

### 모바일 하단 탭바 하나로 모은다 — 상단은 통째로 콘텐츠다

모바일 보드에는 헤더가 없고, 떠 있는 건 **하단 알약 하나뿐이다**.
검색과 프로필이 거기 있다. 둘 다 시트를 열 뿐이라 활성 표시가 없다
(달력·가계부가 있을 때는 뷰 전환 버튼과 활성 판 `tabbar-active`가 있었다).

- **콘텐츠 위에 뜨는 것은 자리를 예약하게 만든다.** 한때 아바타를 우상단에 따로 띄웠는데,
  그 대가로 화면마다 그 자리를 피해 여백을 잡아야 했다(보드 칩 줄의 `pr-12` 등).
  아바타를 알약으로 내리면서 그 예약이 전부 사라졌다 — 새로 뜨는 것을 만들기 전에
  "이걸 피하려고 몇 군데가 여백을 잡아야 하나"를 먼저 세어 볼 것.
- 6.7" 화면에서 우상단은 한 손으로 가장 닿기 어려운 자리다. 초대 수락·조직 전환·로그아웃이
  전부 그 안에 있는데 거기 두면, 자주 쓰는 것은 아니어도 쓸 때마다 손을 고쳐 잡아야 한다.
- **하단 탭바는 알약 하나뿐이고 그 좌우로는 화면이 그대로 보인다.** 감싸는 `nav`는 가로로
  꽉 차 있지만 `pointer-events-none`이라 없는 것과 같고, 알약만 `pointer-events-auto`다 —
  안 그러면 알약 옆 빈 자리를 눌렀을 때 밑의 카드가 아니라 투명한 띠가 탭을 먹는다.
- **`app-viewport`에서 `--tabbar-h`를 빼지 않는다.** 빼면 화면 아래 76px이 아무것도 없는
  죽은 띠로 남아, 알약 하나 띄우려고 화면 밑동을 통째로 가린 꼴이 된다.
  콘텐츠는 화면 끝까지 내려가고 알약이 그 위에 뜬다(알약은 `backdrop-blur`라 밑이 비친다).
  대신 **스크롤 영역 쪽에서 `pb-tabbar`로** 마지막 줄이 알약에 가리지 않을 만큼만 비운다 —
  `MemberColumn`의 목록.
- 아바타(24px)는 옆 아이콘(22px)보다 2px 크다. 높이 22px 상자 안에서 가운데 정렬해 1px씩
  흘려보낸다 — 자르지 않고 중심선만 맞춘다. 빨간 점은 버튼이 아니라 **사진 가장자리**에
  붙인다(버튼 모서리에 두면 사진에서 떨어져 혼자 떠 보인다).
- **배경 원판을 깔지 않는다.** 44px 원판 안에 24px 사진을 넣으면 사진 둘레로 20px짜리 테가
  둘려서, 사진이 이미 원인데 원이 두 겹으로 보인다.
- 팀·내 설정·새 조직은 어쩌다 한 번 들어와 볼일 보고 나가는 화면이라 **평범한 상단 바**를
  둔다 — 뒤로가기와 아바타가 그 안에 있어서 콘텐츠 위에 따로 띄울 것이 없다.

높이 상수는 `app/globals.css`의 `:root`에 `--header-h` · `--board-toolbar-h` · `--tabbar-h`로
두고 미디어 쿼리에서 값만 바꾼다(헤더 0 · 탭바 76px은 PC·폰 같고, 멤버 칩 줄만 폰 전용).
`app-viewport`가 `100dvh`에서 헤더와 세이프 에어리어를 빼 **보드 높이를 고정**하고,
안쪽은 flex로 나눈다 — 멤버 칩 툴바는 있는 만큼만 먹고 나머지를 캐러셀이 가져간다.
화면마다 dvh 산수를 다시 하지 않는다(예전 `board-viewport`/`calendar-viewport`가 그랬고,
칩이 없을 때 `--board-toolbar-h`를 인라인 `0px`로 덮는 보정까지 딸려 왔다).

### 다시 열 때는 마지막 보드부터 — lib/board-cache.ts

마지막으로 본 보드(조직 목록·프로필·멤버·할 일)를 localStorage에 두고(`useBoardCache`), 다시 열면
**그걸로 먼저 그린 뒤** 새로 읽는다 — iOS `OfflineCache`와 같다. 쿠키 `todolight_board_cached`(값은
사용자 id)가 있으면 `(app)/layout.tsx`·`board/page.tsx`가 서버에서 데이터를 기다리지 않고 셸부터 보낸다.
- 캐시는 **하이드레이션 뒤 layout effect에서** 쿼리 캐시에 채운다. 첫 렌더부터 채우면 서버 HTML과 어긋난다.
- 로그아웃·계정 삭제 때 `clearBoardCache()` — 새 로그아웃 경로를 만들면 같이 부를 것.
- 캐시가 없는 첫 방문은 예전처럼 서버가 읽어 하이드레이션한다.

### 홈 화면 앱 첫 진입 — 콜드 스타트를 깨워 둔다

홈 화면 아이콘으로 열면 2초 가까이 흰 화면(스플래시)이 떴다. **데이터가 원인이 아니다** —
가장 큰 조직 보드가 50KB · 쿼리 9ms(2026-10-17 실측). `/board`는 proxy → 페이지 두 단계를
거치는데, 잠든 서버리스는 각각 ~0.9초씩 깨어나고 그게 직렬로 붙는다(깨어 있으면 0.1~0.2초).

그래서 Supabase `pg_cron` + `pg_net`이 KST 07~24시에 5분마다 `/board`(proxy)와 `/`(페이지),
앱이 쓰는 `/api/v1/bootstrap`(토큰 없이 → 401, DB 안 탐)을 두드린다(`20261216110000_keep_warm_api.sql`,
잡 이름 `keep-app-warm`). 둘 다 미인증·무DB 경로다.
Vercel Hobby cron은 하루 한 번이라 못 쓴다. **도메인을 바꾸면 그 잡의 URL도 고칠 것.**

스플래시(`app/splash`)는 iOS가 **홈 화면에 추가하는 순간** 캐시한다 — 2026-08-17 이전에
추가한 아이콘은 지웠다 다시 추가해야 순백 화면 대신 체크 마크가 뜬다.

### 로딩 표시

**스피너를 쓰지 않는다 — 불러오는 자리는 전부 스켈레톤이다.** 곧 뜰 화면과 같은 자리·모양에
은은하게 깜빡이는 상자를 둔다(웹 `animate-pulse`, iOS `.skeletonPulse()`). 빈칸이나 멈춘 회색
상자는 "고장 났나"로 읽힌다. 버튼 안의 처리 중 표시만 예외다.
iOS `SkeletonPulse`는 `TimelineView`로 투명도를 직접 계산한다 — `withAnimation(.repeatForever)`로 만들면
그 트랜잭션이 빠지는 순간까지 따라가 데이터가 왔는데도 스켈레톤이 남아 있었다.

보드는 `BoardSkeleton`을 쓴다. 실제 컬럼과 **같은 폭·높이**(`w-full` /
`sm:w-[330px]`, `h-full`)를 써야 데이터가 도착해도 레이아웃이 튀지 않는다.

### 커서

Tailwind v4 preflight는 버튼 커서를 `default`로 되돌린다. 터치에서는 티가 안 나지만
데스크톱에서는 "누를 수 있는 것"이라는 신호가 통째로 사라진다 —
`globals.css`에서 `button:not(:disabled)` 등에 `cursor: pointer`를 다시 준다.

### 접근성

- 포커스 링은 `globals.css`의 `:focus-visible` 하나로 잡는다. 요소마다 붙이면 새로 만든
  버튼에서 반드시 빠뜨린다. 마우스 클릭에는 뜨지 않는다(`:focus`가 아니라 `:focus-visible`).
  - **거기에 `border-radius`를 박지 말 것.** 이 규칙은 레이어 밖이라 Tailwind의 `rounded-*`를
    전부 이긴다 — 값을 하나 박아 두면 `rounded-xl` 입력창이 포커스되는 순간 각진 상자가 된다.
  - 입력 요소는 `outline-offset: -2px`로 **안쪽에** 그린다. 카드 안에서 폭을 꽉 채우는 칸이
    많아서, 밖으로 그리면 카드 패딩 위로 삐져나오고 `overflow-hidden`에 한쪽만 잘려 나간다.
- `BottomSheet`는 `role="dialog"` + `aria-modal` + Tab 순환 트랩을 갖는다. 열 때 첫 항목에
  포커스를 주고, 닫을 때 열기 전 요소로 되돌린다.
- `prefers-reduced-motion: reduce`에서 애니메이션·트랜지션·스무스 스크롤을 전역으로 끈다.

### 세이프 에어리어

`layout.tsx`의 `viewportFit: 'cover'`가 있어야 `env(safe-area-inset-*)`가 0이 아니다.
이게 빠지면 `pb-safe` · `board-viewport`의 홈 인디케이터 회피가 통째로 무효가 된다.
유틸리티는 `pb-safe` · `pt-safe` · `px-safe`.

### 날짜 입력 — DuePicker

`components/DuePicker.tsx` — 달력도 키보드도 띄우지 않는다. 날짜가 가로로 늘어서 있고
좌우로 밀어 고른다. 열릴 때 선택된 날짜가 화면 가운데 오도록 스크롤을 맞춘다.

`<input type="date">`로 되돌리지 말 것 — 모바일에서 네이티브 피커가 화면 절반을 덮는다.
하루씩 밀고 당기는 −/+ 버튼으로도 되돌리지 말 것 — "다음 주 화요일"까지 가는 데 손이 너무 많이 간다.

**(가계부가 있을 때) 마감일과 가계부의 쓴 날이 같은 피커를 썼다.** 화면마다 다른 피커를 만들면 한쪽에서 고친
조작감이 다른 쪽에 안 따라온다 — 기준일·범위·"없음" 칸만 프롭으로 연다.

| | `anchor` | 범위 | `allowNone` |
|---|---|---|---|
| 마감일 | 오늘(기본) | 뒤로 2주 · 앞으로 석 달 | 있음 |
| 가계부 쓴 날 | 보고 있는 달 1일 | 그 달 전체 | 없음 |

- 범위는 `anchor` 기준으로 세지만 **"오늘/어제/내일" 라벨은 늘 실제 오늘 기준**이다.
- 가계부가 `anchor`를 쓰는 이유: 오늘 기준으로 늘어놓으면 7월을 보면서 적은 지출이 8월로
  저장돼 목록에서 사라진다. 달을 넘기면 `key={month}`로 다시 마운트해 스크롤도 다시 잡는다.
- 가운데 정렬은 `offsetLeft`가 아니라 **두 `getBoundingClientRect()`의 차이**로 잰다.
  `offsetLeft`는 스크롤러가 아니라 가장 가까운 positioned 조상 기준이라, 스크롤러가
  positioned가 아니면(대부분 그렇다) 선택 날짜가 화면 밖으로 밀린다.

### 할 일 쓰기 동작 — useTodoMutations

보드의 모든 쓰기(추가·체크·수정·삭제·되살리기·메모)는 `hooks/useTodoMutations.ts`를 거친다.
서버 액션을 컴포넌트에서 직접 부르지 말 것 — 낙관적 반영과 롤백이 흩어지면 금방 어긋난다.

- **추가·체크·삭제·수정은 낙관적으로 반영한다.** 모바일에서 서버 왕복(200~500ms)을 기다리면
  탭이 씹힌 것처럼 느껴진다.
- **추가는 행 id를 클라이언트가 정해서 보낸다**(`createTodo`의 `id`). 임시 id로 그렸다가
  나중에 바꾸면 그 사이 도착한 실시간 INSERT가 다른 id로 보여 카드가 둘로 늘어난다.
  같은 id면 실시간 병합이 그냥 같은 행 갱신이 된다.
  (예전에는 `MemberColumn`이 `createTodo`를 직접 부르고 응답 뒤 목록을 통째로 다시 읽어서,
  추가 한 번에 서버 왕복 두 번 ~700ms 동안 화면이 멈춰 있었다.)
- `onMutate`는 **반드시 `cancelQueries`를 먼저 await한다.** `onSettled`마다 invalidate가
  돌기 때문에 이전 refetch가 날아다니는 상황이 흔한데, 그게 낙관적 패치보다 늦게 도착하면
  방금 바꾼 값을 옛날 값으로 덮어써서 체크가 저 혼자 풀린 것처럼 보인다.
- **오프라인이면 추가·체크·수정·삭제만 쌓아 둔다**(`lib/outbox.ts` · `useOutbox`, iOS `PendingWrite`와 같은 목록).
  창을 닫아도 localStorage에 남아 다음에 열 때 보낸다. 나머지 쓰기는 `networkMode: 'always'`로 바로 실패시킨다 —
  메모·넘기기·대신 처리가 몇 시간 뒤 몰래 나가면 안 된다. 새 로그아웃 경로에서는 `clearOutbox()`도 부를 것.
- 실패하면 `onMutate`가 잡아 둔 스냅샷으로 롤백하고 이유를 토스트로 알린다.
- `handled_by` / `completed_at`은 **서버와 같은 규칙으로 미리 채운다** — 안 그러면
  "대신 처리" 배지가 한 번 깜빡인다.
- 메모도 낙관적으로 그린다 — 작성자 이름·아바타는 멤버 캐시에 이미 있다. 서버 id를 받기 전의
  임시 메모(`isPendingNote`)는 고치거나 지울 수 없다.
- **조회는 서버 액션이 아니라 `/api/v1` fetch다**(`lib/api-read.ts`). Next는 서버 액션을 한 번에
  하나씩만 보내서, 재조회가 다음 체크의 쓰기 앞에 줄을 섰다. 쓰기는 그대로 서버 액션이다.
- **지우기는 실행취소 토스트를 띄운다**(`lib/toast.ts`의 `showUndo`). 소프트 삭제라
  `restoreTodo`로 되살릴 수 있고, 확인 창을 묻는 것보다 이쪽이 빠르고 안전하다.

### 넘기기 — 내 할 일을 팀원에게

펼친 카드의 「넘기기」 → `GiveSheet`에서 사람을 누르면 그 사람 컬럼의 **맨 위로** 옮겨진다.
확인 창 없이 바로 넘어가고 실행취소 토스트로 되돌린다(지우기와 같은 이유).
메모 칸은 사람 목록 **위에** 있다 — 쓰고 나서 누르는 순서라야 한다.

- 할 수 있는 사람은 지우기와 같다: 주인 · 만든 사람 · 방장/관리자. 끝낸 일은 못 넘긴다.
- `give_todo` RPC 한 번이 권한 검사(행 `for update`) · 이동(advisory lock으로 맨 위 position) ·
  받는 사람의 같이하기 참여 해제 · 메모를 한 트랜잭션으로 한다. 참여를 안 풀면 주인이면서
  참여자라 컬럼에 두 번 뜬다.
- **`todos.given_by`를 따로 둔다.** 부탁 배지는 `created_by`를 보는데, A가 부탁한 걸 내가
  C에게 넘기면 C 카드에 "A가 부탁"이 뜬다. `given_by ≠ owner_id`면 "OOO이 넘김"이 부탁 배지
  **대신** 뜬다. `created_by`는 건드리지 않는다 — 지울 권한이 거기 걸려 있다.
- `updateTodo({ ownerId })`도 같은 함수를 탄다. 예전엔 조직 멤버면 누구나 남의 할 일 주인을
  바꿀 수 있었다.
- 시트는 카드 안이 아니라 `BoardPane`에서 그린다 — body로 포털된 시트 안의 클릭이 카드
  입장에선 바깥 클릭이라, 카드가 접히며 시트까지 언마운트된다.

### 남이 끝낸 내 할 일 — 주인이 확인할 때까지 맨 위

남이 내 할 일을 대신 처리하면 예전엔 푸시 한 번이 전부였다. 놓치면 그 카드는 완료 구역에 묻혀
"해결된 줄도 모르는" 상태가 된다. 그래서 **주인이 확인할 때까지 주인 컬럼 맨 위**(미완료보다 위)에
고정하고, 처리한 사람·남긴 메모를 보여 준다. 체크를 한 번 더 누르면(`acknowledgeHandled`) 내려간다.

- 확인 대기 = `status='done' and handled_by <> owner_id and owner_seen_at is null`(`lib/todo-ack.ts`).
- `owner_seen_at`은 **DB 트리거가 정리한다** — 완료가 풀리거나 새로 완료되면 null.
  액션마다 챙기지 않는 이유: iOS 1.0은 이 컬럼을 모르는 채로 같은 액션을 부른다.
- `fetch_org_board`는 확인 대기를 "완료 최근 20개" 밖이어도 늘 싣는다.
- 주인 본인 화면에서만 고정한다. 남들에게는 여느 완료 카드다. 완료 숨김 설정과 무관하게 보인다.
- 확인 대기 카드의 체크는 "봤다"이지 완료 취소가 아니다. 그다음 체크부터 예전처럼 되돌리기다.

### 편집 중 실시간 충돌

카드 인라인 수정은 편집을 시작한 순간의 값을 `editBase` ref에 잡아 두고, 저장할 때 그 값과
비교해 "안 바뀜"을 판정한다. **현재 `todo.title`과 비교하면 안 된다** — 편집하는 동안 실시간으로
들어온 남의 수정이 "내가 바꾼 것"으로 오인돼 그대로 덮어써진다.

### 컬럼 안 정렬

급한 것부터 위로 — **지난 마감 → 오늘 → 나중 → 마감 없음**. 마감이 같으면 나중에 넣은 것이
위로 온다(`position`은 새 할 일일수록 작다). 완료한 일은 맨 아래에 **최근 끝낸 순**으로 쌓는다.
`MemberColumn`이 클라이언트에서 정렬한다 — 서버는 `position` 순으로만 준다.

### 카드 펼침은 한 번에 하나

펼침 상태는 `BoardClient`의 `openTodoId` 하나뿐이다. 여러 개가 동시에 열려
있으면 컬럼이 길어져 무엇이 남았는지 한눈에 안 들어온다. 다른 카드를 열거나, 레이아웃을
바꾸거나, 다른 멤버로 이동하면 접힌다.

펼친 내용의 순서는 **메모 목록 → 메모 입력 → 동작 줄(마감 알약 · 편집 · 넘기기 · 같이하기)**이다.
자주 하는 일이 메모 한 줄이라 그게 먼저 와야 하고, 동작을 한곳에 모아야 내 할 일과 남의
할 일에서 버튼이 있는 자리가 같다. "대신 처리"는 여기 없다 — 체크박스가 그 일을 한다.

**마감은 편집 폼을 거치지 않는다.** 동작 줄 맨 앞의 알약이 지금 값이자 고치는 버튼이고,
날짜를 고르는 순간 저장된다(알약 → 날짜, 두 번). 예전엔 「수정」 → 알약 → 날짜 → 「저장」
네 번이었다. 그래서 「편집」은 **제목만** 고친다. `edit`는 **바꾼 칸만** 보낸다 — 마감만
바꾸면서 제목까지 실으면 그 사이 실시간으로 들어온 남의 제목 수정을 덮어쓴다.
알약 루트는 `contents`로 풀어 버튼들과 한 줄에 서고, 레일은 `basis-full`로 다음 줄을 통째로 쓴다.

### 화면만 막던 규칙은 서버도 막는다

화면에서 숨긴 동작은 `/api/v1`(iOS)로는 그대로 열려 있다. 그래서 서버 액션이 같은 규칙을 갖는다:

- 제목·마감 고치기, 지우기, 되살리기, 넘기기 — 주인 · 만든 사람 · 방장/관리자(`canManageTodo`).
  `loadTodoForMember`가 이미 읽은 role을 쓰므로 조회가 늘지 않는다.
- 남의 할 일을 `done`으로 바꾸는 건 `setTodoStatus`가 아니라 `handleForMember`(메모 필수)로만.
- `handleForMember`는 `handle_for_member` RPC 한 트랜잭션이다 — 완료 표시와 메모가 별개 요청이라
  메모 없이 완료된 할 일이 남을 수 있었다. 이미 끝난 할 일이면 막는다(동시에 누르면 나중 사람이
  `handled_by`를 덮어썼다). 화면에서는 `useTodoMutations.handOff`로 낙관적으로 끝낸다.

### 할 일 카드 정렬

체크박스 · 제목 · X 세 칸은 **모두 `py-2`로 위 패딩을 맞춰** 첫 줄 기준선이 겹치게 한다.
그 패딩이 곧 터치 영역이다(아이콘 20px + 상하 8px = 36px).
음수 마진으로 위치를 미세 조정하지 말 것 — 폰트나 줄 높이가 바뀌면 바로 어긋난다.

### 터치 타깃

`components/ui.tsx`의 `Button` / `Input`은 모바일에서 크고 `sm:`에서 조밀해진다
(`md` 기준 48px → 40px). Apple HIG 최소 44pt에 맞춘 것이니 개별 화면에서 임의로 줄이지 말 것.
할 일 체크박스처럼 시각 요소가 작아야 하는 경우에는 **패딩으로 탭 영역만 넓힌다**
(`TodoCard`의 `-my-1 p-2.5` 패턴).

### 보드

멤버별 컬럼의 가로 스냅 캐러셀. 손가락으로 좌우로 밀어 팀원을 오간다.
내 컬럼이 항상 첫 번째라 열자마자 내 할 일부터 보인다.

- 모바일은 **한 화면에 한 명만** 보여야 한다. 컬럼 폭은 `w-full`(스크롤 컨테이너의 콘텐츠
  폭)이고, 스크롤러에 `scroll-pl-3`을 준다. 이 `scroll-pl`이 없으면 두 번째 컬럼부터
  스냅 기준이 패딩을 무시해 옆 컬럼이 삐져나온다. `100vw`로 잡는 것도 금물 —
  스크롤바 폭만큼 어긋난다.
- `sm:` 이상은 330px 고정이라 여러 명이 한눈에 들어온다.
- **마우스 드래그로 밀 수 있다**(`hooks/useCarousel.ts`). 터치는 네이티브 스크롤이 이미
  좋지만(관성·스냅·컬럼 내부 세로 스크롤이 전부 공짜), 마우스에는 그런 게 없어서
  가로 스크롤바를 찾거나 shift+휠을 눌러야 했다.
  - `pointerType === 'mouse'`일 때만 붙인다. 입력 요소 위에서 시작하면 무시한다.
  - 4px 넘게 움직여야 드래그로 친다. 그 전에는 그냥 클릭이다.
  - 드래그 중에는 `scroll-snap-type: none` — 켜진 채로는 칸마다 걸려 손을 따라오지 않는다.
    놓을 때 스냅을 되돌리고 가장 가까운 칸으로 직접 보낸다(브라우저가 항상 붙여 주지 않는다).
  - **드래그 끝 지점의 클릭 한 번을 capture에서 삼킨다.** 안 그러면 컬럼을 밀었을 뿐인데
    그 자리의 할 일이 완료 처리된다.
  - `user-select`는 드래그하는 동안만 잠근다. 상시로 걸면 할 일 제목·메모를 복사할 수 없다.
  - **무한 순환은 하지 않는다.** 복제본을 앞뒤에 덧대는 방식이었는데, 되감기 타이밍·복제본
    상태·스크롤 튐까지 딸려 오는 것에 비해 얻는 게 적었다.
- 스크롤러 DOM은 ref가 아니라 **state로도 들고 있는다**. 보드는 뷰 전환 애니메이션이 끝난
  뒤에야 마운트되기 때문에, ref만 보고 이펙트를 걸면 첫 실행 때 null이라 드래그 리스너가
  영영 붙지 않는다.
- 현재 위치는 스크롤 위치에서 역산해 상단 멤버 칩 하이라이트에 반영한다.
  멤버 칩을 탭하면 그 컬럼으로 부드럽게 이동한다.

보드가 나타날 때는 `AnimatePresence` + opacity·y 8px다.
**transform은 바깥 래퍼에만 건다** — 스크롤 스냅 컨테이너 자체에 걸면 스냅 위치가 어긋나서,
캐러셀은 `motion.div` 안에 별도 `div`로 감싸 두었다. 모션 최소화는
`useReducedMotion()`으로 따로 처리한다 — framer-motion은 CSS 미디어 쿼리를 따르지 않는다.

캐러셀 `resetKey`는 조직 id다 — 조직을 바꾸면 내 할 일(첫 컬럼)부터 다시 보인다.

완료한 할 일 표시 여부는 **보드가 아니라 설정(`/me`)에 있고 `profiles.show_done`에 저장한다.**
기기를 옮겨도 같은 화면이어야 하는 취향이지, 화면마다 껐다 켜는 값이 아니다.
기본은 보임 — 팀원이 뭘 끝냈는지가 곧 공유의 목적이다.

### 키보드는 적는 동안에만

입력칸 밖을 누르면 키보드를 내린다 — 웹 `useDismissKeyboardOnOutsideTouch`(AppShell, 터치만),
iOS `KeyboardDismissOnTap`(창에 단 UIKit 탭 인식기, 원래 탭은 그대로 간다).
- 다른 입력칸을 누르면 그대로 옮겨 간다.
- **지금 칸과 같은 줄의 버튼(「추가」·메모 보내기)에서는 내리지 않는다** — 웹은 같은 `<form>`,
  iOS는 지금 칸 둘레 72pt. 거기서 내리면 보내고 포커스를 다시 잡느라 키보드가 깜빡인다.
- 웹 시트는 `useKeyboardInset`(visualViewport)만큼 들어 올린다 — iOS Safari는
  `resizes-content`를 안 따라서 시트 안 칸이 키보드 뒤에 깔렸다.
- 대신 처리·새 조직처럼 **쓰는 게 목적인 화면**만 열자마자 키보드를 띄운다.

### 지난 마감은 카드에 띄우지 않는다

카드의 마감 배지는 **오늘·앞으로의 마감만** 띄운다(`showDueBadge` · iOS `Due.showsBadge`).
예전엔 "어제"·"4일 지남"을 빨갛게 띄웠는데, 못 한 사정이 있는 일에 꾸중처럼 읽힌다는
사용자 컴플레인이 있었다(2026-12-18 진형 확정). 끝낸 일의 지난 마감도 띄우지 않는다.
- 지난 마감은 **정렬로만** 드러난다 — 컬럼 맨 위(지난 마감 → 오늘 → …)는 그대로다.
- 펼친 카드의 마감 알약(고치는 버튼)에는 값이 있어야 하므로 날짜만 적는다(「12월 14일」, `formatDueDay` · `Due.label`).
  빨간색도 "N일 지남"도 쓰지 않는다. **"지남"·빨강을 되살리지 말 것.**
- 메모·초대 시각은 그대로 `formatRelativeDay`.

### 폼의 키보드 흐름 — lib/forms.ts

`<form>` 안의 텍스트 입력에서 Enter는 브라우저가 **곧바로 폼을 제출한다**(implicit
submission). 그래서 `enterKeyHint="next"`라고 적어 놓고 실제로는 넘어가지 않는 칸이
여럿 있었다 — 절반만 채운 채 제출되거나, 제출 조건을 못 넘겨 아무 일도 안 일어난 것처럼 보였다.

- 중간 칸: `enterKeyHint="next"` + `onKeyDown={e => focusNextOnEnter(e, nextRef.current)}`
- 마지막 칸: `done`/`go`/`send`만 주고 브라우저의 기본 제출에 맡긴다
- `<form>` 밖의 홀로 있는 칸(내 설정의 이름): `submitOnEnter(e, run)`
- **`isComposing` 검사가 필수다.** 한글을 조합하는 중의 Enter는 글자를 확정하는 키다 —
  안 거르면 "커피"를 치고 넘어가는 순간 마지막 글자가 끊긴다.
- ref를 **엘리먼트로** 넘긴다(`focusNextOnEnter(e, ref.current)`). ref나 ref를 읽는 함수를
  렌더 중에 넘기면 `react-hooks/refs`가 막고, 값은 키를 누르는 순간에 읽는 게 맞다.

여러 줄 입력(`<Textarea>`, 대신 처리 메모)에는 붙이지 않는다 — 거기서 Enter는 줄바꿈이다.

### 설정은 즉시 저장한다

`/me`에는 저장 버튼이 없다. 테마와 언어는 고르는 순간 화면이 이미 바뀌고 사진은 고르는 즉시
올라가는데, 그 상태에서 저장 버튼만 남겨 두면 "어떤 건 눌러야 남고 어떤 건 안 눌러도 남는지"를
화면이 설명하지 못한다. 이름만 예외로 입력이 멎은 뒤(700ms) 보낸다.
**조직 이름(`/team`)도 같은 규칙이다** — 저장 버튼이 없다. 비우면 보내지 않고, 실패하면 서버 이름으로 되돌린다.
조직 이름은 Enter·칸을 떠날 때도 바로 보낸다. 바꾼 이름·아이콘은 `patchOrg`(`lib/org-cache.ts`)로 `['my-orgs']` 캐시를 직접 고친다 — `router.refresh()`만으로는 옛 값이 남는다.
실패하면 토스트로 알리고 **값을 되돌린다** — 무엇을 어떤 값으로 되돌릴지는 호출한 쪽이 안다.

**언어·테마를 바꾸는 순간은 흐린 판으로 짧게(350ms) 덮는다** — 화면 전체가 한꺼번에 다시 칠해지는
중간 상태가 깨진 것처럼 보인다. 웹은 `MeClient`의 포털(`router.refresh` 트랜지션이 끝날 때까지),
iOS는 `ThemedRoot`(`.id(lang)` 바깥이라 트리를 새로 만들어도 안 끊긴다).

**문의는 메일 앱으로 연다**(「문의」 카드 — 의견 보내기 · 개인정보 문의). 폼을 두면 메일 발송 수단과
답장 주소가 따로 필요하다. 본문 끝에 계정 ID를 미리 적는다. 받는 곳은 `CONTACT_EMAIL`(iOS `AppConfig.contactEmail`).

고른 표시는 `border-accent bg-accent-soft`로 준다. `surface-alt`만으로는 어두운 테마에서
카드 배경과 거의 같은 색이라 무엇을 골랐는지 보이지 않는다.

### 스크롤 막대는 그리지 않는다

`globals.css`가 전역으로 감춘다(`scrollbar-width: none` + `::-webkit-scrollbar`).
이 앱은 스크롤 영역이 겹겹이다 — 멤버 컬럼 안, 가로 캐러셀, 시트 내용, 날짜 피커.
그때마다 회색 막대가 카드 위에 얹혀 테두리가 두 겹처럼 보이고, 가로 스크롤러에서는 막대가
차지한 높이만큼 칸이 위로 밀린다. 스크롤과 키보드 이동은 그대로다 — 그리는 것만 끈다.
컴포넌트마다 따로 붙이지 말 것.

### 그 밖의 iOS 대응

- 이메일 입력에는 `autoCapitalize="none"` · `autoCorrect="off"` · `inputMode="email"` 필수 —
  iOS가 첫 글자를 대문자로 바꿔 로그인이 실패한다
- 입력 폰트는 모바일에서 16px 미만이면 Safari가 화면을 강제 확대한다
  (`globals.css`의 미디어 쿼리가 `!important`로 막아 둠)
- 그래도 확대되는 경우가 있어 viewport에 `maximumScale: 1`을 둔다. iOS 10부터 Safari는
  **사용자의 핀치 줌은 이 값과 무관하게 늘 허용**하므로 막히는 건 자동 확대뿐이다.
  `userScalable: false`는 쓰지 말 것 — 그건 의도가 다르고 접근성을 실제로 깬다
- `interactiveWidget: 'resizes-content'` — 키보드가 올라오면 뷰포트를 줄여서 콘텐츠가
  키보드 뒤로 숨지 않게 한다
- 드롭다운 대신 `components/BottomSheet.tsx`를 쓴다 — 터치에서 `onBlur` 타이밍이 어긋나
  메뉴가 먼저 닫혀버린다. 아래로 끌어내리면 닫힌다
- 시트 내용은 `max-h-[70dvh]`로 스크롤한다. 패널 전체를 스크롤 컨테이너로 만들면
  드래그로 닫기와 엉킨다
- 토스트는 sonner의 `richColors`를 쓰지 않는다 — 자체 팔레트라 잉크 블랙에서 흰 박스로 튄다.
  `toastOptions.classNames`로 시맨틱 토큰을 직접 입힌다
- sonner 기본 폭은 356px 고정이라 393px 화면에서 좌우 여백까지 더하면 넘친다. 토스트는 내용만큼만
  차지하는 알약이고, `globals.css`가 토스터를 화면 양옆 1rem 띠로 고정한 뒤 토스트를
  `left/right: 0 + fit-content + margin auto`로 가운데에 둔다. sonner의 가운데 정렬(PC `left: 50%`,
  폰 `width: 100%`)은 고정 폭 전제라 그대로 두면 한쪽으로 쏠린다.
  **`offset`·`mobileOffset`은 `{ bottom }` 객체로 줄 것** — 문자열은 네 변 모두에 들어가 좌우까지 민다
- 크롬 UI(헤더·툴바·버튼)에는 `no-select`를 붙이되, 할 일 제목·메모는 복사할 수 있어야 하므로
  `body` 전체에 `user-select: none`을 걸지 말 것

### 아이콘

`app/icon.svg`(파비콘)와 `app/apple-icon.tsx`(홈 화면용 180px PNG, `next/og`의 ImageResponse)
둘 다 베이지 배경 + 검정 "Todo" 텍스트다. iOS는 SVG 터치 아이콘을 제대로 다루지 않아
apple-icon만 PNG로 그린다.

### 사람 이름 뒤 조사

`subjectParticle(name)` — 받침이 있으면 "이", 없으면 "가".
"최진형이 부탁" / "최진우가 부탁". 하나로 고정하면 반드시 한쪽이 어색해진다.
한글이 아니면(영문·숫자) "가"로 둔다.

### 안내 문구 말투

사용자에게 보이는 모든 문구는 **해요체**로 쓴다 — 토스트, 빈 화면, 폼 설명, 그리고
**서버 액션이 throw하는 에러 메시지까지**. 액션 에러는 `wrap()`을 거쳐 그대로 토스트에 뜨기
때문에 "~할 수 없습니다"가 하나만 섞여도 바로 튄다.
개발자만 보는 문구(`OrgContext`의 훅 사용 오류 등)는 예외다.

### 위험한 동작

`Button`의 `danger`는 **꽉 채운 빨강**이고 되돌릴 수 없는 동작에만 쓴다.
멤버 내보내기처럼 복구 수단이 없는 건 빨간 버튼 하나로 끝내지 않고
`BottomSheet` 확인을 한 단계 더 둔다(`TeamClient`의 멤버 관리 시트 안에서 `confirmKick`으로
한 번 더 묻는 패턴). 멤버 목록 자체에는 버튼을 늘어놓지 않는다 — 멤버가 늘수록 목록이
버튼밭이 되고, 되돌릴 수 없는 빨간 버튼이 늘 떠 있게 된다. 행을 누른 사람 것만 시트로 연다.
반면 할 일 X는 소프트 삭제라 확인 없이 바로 지운다 — 복구 가능한 것과 아닌 것을 구분한다.

### 아바타

프로필 사진이 있으면 사진, 없으면 **이름 첫 글자 + 색**으로 사람을 구분한다
(`lib/avatar.ts`, `components/Avatar.tsx`).
색을 고르지 않은 사용자는 `getAvatarColor(null, userId)`가 id 해시로 하나를 결정적으로 배정하므로,
가입 직후에도 팀원끼리 색이 겹치지 않고 안정적이다. 저장 컬럼은 `profiles.avatar_color`
(색 키 문자열, 예: `sea`). **색은 고르게 하지 않는다** — 계정 id에서 결정적으로 배정하므로
설정 화면을 늘리지 않으면서 팀원끼리 잘 겹치지 않는다. 팔레트는 12색이고 밝은·어두운 테마
양쪽에서 읽히는 중간 밝기다.

**"남의 사진 숨기기" 설정은 두지 않는다.** 아바타는 사람을 구분하려고 있는 것이고 사진을
지우면 구분이 오히려 흐려진다. 그 설정 하나 때문에 `Avatar`가 앱 컨텍스트를 읽어야 했고,
그래서 아바타 하나 그리는 데 클라이언트 컴포넌트가 필요했다.

**사진 업로드**(`lib/image-upload.ts`)는 Supabase Storage를 쓴다.
사람 아바타는 `avatars`, 조직 아이콘은 `org-images` 버킷이다.

- 원본을 그대로 올리지 않는다 — 캔버스로 가운데를 정사각형으로 잘라 webp로 줄인다
  (폰 사진 3~5MB → 수십 KB). **프로필 640px · 조직 아이콘 256px** — 프로필은 눌러서 크게 보기 때문이다.
- 경로는 사용자마다 하나로 고정(`{userId}/avatar.webp`)하고 `upsert`로 덮어쓴다.
  파일이 쌓이지 않는 대신 브라우저가 옛 이미지를 캐시하므로, 저장하는 URL 끝에
  `?v={timestamp}`를 붙여 무효화한다.
- 버킷은 **public**이다. 서명 URL 만료를 관리할 필요가 없고 아바타는 새어도 피해가 없다.
  쓰기는 `storage.objects` 정책이 `(storage.foldername(name))[1] = auth.uid()`로 막는다 —
  즉 남의 폴더에는 못 올린다.
- **사진 자체가 버튼이다**(`EditablePhoto` — 웹·iOS 같은 이름). 오른쪽 아래 카메라 표시가 누를 수 있다를
  알린다. 사진이 없으면 바로 고르기, 있으면 「다른 사진 고르기 · 사진 지우기」. 예전엔 「사진 바꾸기」·「삭제」
  버튼 두 개가 카드 한 줄을 차지했다. 프로필 사진과 조직 아이콘이 같이 쓴다.
- **프로필 사진은 올리기 전에 동그라미에 맞춘다**(`PhotoCropper` — 웹·iOS 같은 이름). 고르면 창이 하나 더 떠서
  끌어 옮기고 벌려 키운다(1~4배). 계산은 `lib/photo-crop.ts` · iOS `PhotoCrop` 한 벌이고 두 테스트가 같은 경우를 지킨다.
  저장은 여전히 정사각형이다 — 크게 보기가 네모라, 동그라미로 잘라 두면 모서리가 빈다.
  시트로 띄우지 말 것 — 아래로 끌면 닫히는 시트가 사진을 끄는 손과 다툰다. 조직 아이콘은 그대로 가운데를 자른다.
- **프로필 사진을 누르면 크게 뜬다**(`PhotoViewer` — 웹·iOS 같은 이름). 보드 컬럼 머리줄, 팀 화면의 멤버 줄,
  `/me` 사진 메뉴의 「사진 크게 보기」. 이미 다른 일을 하는 아바타(멤버 칩 · 탭바 · 사람 고르기 시트)에는 붙이지 않는다.
  사진이 없으면 눌리지 않는다. 팀 화면의 줄은 사진만 확대이고 나머지는 관리 시트다 — 버튼을 겹치지 말고 옆에 둘 것.
- 사진은 "저장" 버튼을 기다리지 않고 맞추기를 끝내는(조직 아이콘은 고르는) 즉시 업로드·반영한다. 업로드가 끝났는데 저장을
  또 눌러야 하면 올라간 건지 알 수 없다.
- **바꾼 사진·이름은 캐시를 직접 고친다**(웹 `patchMyIdentity` · iOS `MyProfileChange`). 내 얼굴은
  `['my-profile']`·조직마다의 `['members', orgId]`·메모 작성자에 흩어져 있고 `router.refresh()`는
  어느 캐시에도 안 들어가서, 사진을 바꿔도 앱을 다시 켤 때까지 옛 얼굴이 남았다.
  iOS는 `AsyncImage` 대신 `RemoteImage`(주소별 메모리 캐시 · 취소되면 다시 받기)를 쓴다.

**조직 아이콘**(`components/OrgIcon.tsx`)은 사람 아바타와 구분되도록 원이 아니라 **둥근 사각형**이다.
없으면 조직 이름 첫 글자 + 조직 id에서 뽑은 색. 헤더의 조직 이름 왼쪽, 조직 시트, 팀 화면에 나온다.
업로드는 방장/관리자만 — `org-images` 버킷 정책이
`public.is_org_manager((storage.foldername(name))[1]::uuid)`로 막는다(경로 첫 폴더가 조직 id).

### 상태를 effect로 만들지 말 것

`react-hooks/set-state-in-effect` 규칙이 켜져 있다. localStorage처럼 React 밖의 값은
`useEffect` + `setState`가 아니라 `useSyncExternalStore`로 읽는다 (`hooks/useActiveOrg.ts` 참고).

## 디자인 시스템

테마는 3개다 — **시스템**(기본) · **화이트** · **다크**. 3열 격자 한 줄이다.
웹과 iOS가 같은 세 가지를 쓴다(iOS 색은 `scripts/gen-ios-theme.mjs`가 이 CSS에서 생성한다).

팔레트 테마(Solarized · Nord · Dracula)는 2026-10-18에 걷어 냈다. 고를 거리가 많을수록
화면마다 6벌의 대비를 지켜야 했는데, 실제로 고른 사람이 없었다.

- `system`은 칠해지는 값이 아니라 "기기 설정을 따른다"는 뜻이다.
  `resolveTheme(preference, prefersDark)`가 실제 `data-theme` 값을 정하고,
  시스템을 고른 동안에는 `matchMedia` 구독을 유지해 설정이 바뀌면 바로 따라간다.
- **첫 페인트 전에 칠해야 한다.** React가 붙은 뒤에 칠하면 다크를 쓰는 사람에게 흰 화면이
  한 번 번쩍인다 — `layout.tsx`의 렌더 블로킹 인라인 스크립트가 localStorage를 읽어 먼저 칠한다.
  테마를 추가하면 그 스크립트의 목록도 함께 고칠 것.
- `:root`가 밝은 기본값을 깔고 다크 블록은 달라지는 토큰만 덮는다. 그림자·`color-scheme`은
  "어두운 테마 공통" 블록에 따로 있다 — 어두운 테마를 다시 더하면 거기에 선택자만 붙인다.
- `resolveTheme`은 모르는 값이 오면 기기 설정으로 떨어진다. 테마를 없앨 때 DB에 남은
  옛 값이 화면을 깨뜨리지 않는다.

컴포넌트는 항상 시맨틱 토큰만 쓴다:

```
bg-canvas / bg-canvas-soft / bg-surface / bg-surface-alt
text-ink / text-ink-secondary / text-ink-muted / text-ink-faint / text-ink-invert
border-hairline / border-hairline-strong
bg-accent / text-accent-ink
```

토큰 실값은 `app/globals.css`의 `:root[data-theme="..."]` 블록에 있다.
**새 테마를 추가할 때는 이 블록 하나와 `lib/themes.ts`의 `THEMES` 배열, `layout.tsx` 인라인 스크립트, `scripts/gen-ios-theme.mjs`를 같이 고친다** —
컴포넌트에 하드코딩된 색이 들어가면 테마 유료화가 깨진다.

### 흰 바닥 · 검정 알약 · 시간대 빛 (2026-12 개편)

- **바닥(`--canvas` #f4f5f7)은 카드(`--surface` #fff)보다 한 톤 어둡다.** 카드는 테두리 없이
  `shadow-level-1`로 뜬다. 바닥과 카드가 같은 흰색이면 그림자만으로는 층이 안 생긴다.
- 버튼은 전부 **알약**(`rounded-full`)이다. 주 버튼은 검정(`solid`), 보조는 연회색(`outline` —
  이름은 그대로지만 테두리가 없다). 모서리는 바깥일수록 크다: 시트 32 · 컬럼 28 · 카드 24/16 · 버튼 알약.
- **화면 위쪽 빛**(`components/CanvasGlow.tsx`, `--canvas-tint-*`)은 기기 시각의 시간대
  (`html[data-daypart]` — 아침 살구 · 낮 하늘 · 저녁 라벤더)로 색이 바뀐다. 첫 값은 `layout.tsx`
  인라인 스크립트가, 켜 둔 동안의 경계는 `lib/glow.ts`의 `daypartAt`이 정한다 — **경계값을 두 곳 같이 고칠 것.**
  시간대 알파는 낮(`:root`) 값보다 크지 않게 둔다 — 대비 검사 스크립트는 `:root` 값만 본다.
- 할 일을 끝낸 순간에만 빛이 한 번 밝아진다(`pulseGlow`, `useTodoMutations`의 완료·대신 처리).
  다른 동작에 붙이지 말 것 — 모든 동작이 빛나면 아무것도 빛나지 않는다.
- `providers.tsx`의 `MotionConfig reducedMotion="user"`가 모션 줄이기에서 framer-motion 이동을 끈다.
- 토스트는 검정 알약으로 **아래**(탭바 위)에서 뜬다. 실행취소가 엄지 자리에 오게.

테마 선택값은 `profiles.theme`에 저장하고 localStorage(`todolight_theme`)에 캐시해서
로드 시 깜빡임을 막는다.

## 주의사항

- **`middleware.ts` 절대 생성 금지** — Next.js 16에서 `proxy.ts`와 충돌
- **새 RPC를 만들면 `anon`·`authenticated`의 EXECUTE를 회수할 것** — PostgREST가
  public 스키마 함수를 그대로 `/rest/v1/rpc/<name>`으로 노출한다. actor를 파라미터로 받는
  함수를 열어 두면 그대로 권한 상승이다(「동시 요청과 원자성」 참고)
- **RPC가 `returns public.<table>`이면 행 **전체**가 클라이언트로 간다** — `createOrg`처럼
  클라이언트로 보낼 컬럼을 골라 담을 것
- 인덱스 없는 FK 린트 10건은 **일부러 두었다.** 그 린트의 전제는 "부모 행이 지워질 때"인데
  이 스키마에서 실제로 지워지는 부모는 조직뿐이다(`profiles`는 계정 삭제 뒤에도 묘비로
  남는다). 앱이 사람 id 단독으로 조회하는 곳도 없다 — 쓰기마다 갱신할 인덱스만 늘 뿐이다.
  예외로 `org_invites(org_id)`는 만들었다(조직 삭제 cascade가 훑는데 기존 인덱스는
  `where status='pending'` 부분 인덱스라 거절·취소된 초대를 못 덮는다)
- 보호 라우트를 추가하면 `proxy.ts`의 `PROTECTED_PREFIXES`와 `config.matcher` 양쪽에 등록
- `lib/supabase-admin.ts`는 서버에서만 import (`server-only` 가드가 걸려 있음)
- 모든 서버 액션은 `requireAuth()` + 조직 소속 검사로 시작
- 컴포넌트에 색을 하드코딩하지 말 것 (테마 토큰만 사용)
- 날짜 표시는 KST 기준 (`lib/utils.ts`의 `todayKST`, `formatRelativeDay`)

## 브랜치와 버전

작업 브랜치 → `dev` → `main`(= 운영 배포). PR은 `dev`로 연다. App Store 버전마다 태그·GitHub Release 하나.
규칙은 **`docs/branches-and-releases.md`**.

## 향후 계획

매일 개선하고 월요일마다 iOS를 업데이트한다 — 절차는 **`docs/weekly-cycle.md`**, 할 일 순서는
**`docs/improvement-backlog.md`**.

- 유료 테마 결제 연동 (`lib/themes.ts`의 `THEMES`에는 아직 유·무료 구분 자체가 없다 —
  `ThemeDef`에 필드를 더하는 것부터가 시작이다)
- 할 일 드래그 정렬 UI (`position`이 double이라 서버 액션만 새로 만들면 된다)
- iOS 앱 App Store 출시 — 절차는 **`docs/ios-release.md`**에 있다.
