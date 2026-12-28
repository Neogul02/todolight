# /api/v1 — 네이티브 클라이언트용 HTTP 계층

> **Swift 모델의 근거는 이 문서 하나여야 한다.** 여기와 코드가 어긋나면 코드가 맞고 이 문서가
> 틀린 것이니 곧바로 고칠 것. 엔드포인트를 추가하면 표에 줄을 더한다.
>
> 작성 기준: 2026-09-08 · 커밋 `41e0026` 이후

이 계층은 **백엔드가 아니다.** 로직은 전부 `app/actions/*`의 서버 액션에 있고 웹이 매일 그걸
쓴다. 여기 있는 파일들은 JSON을 풀어 액션에 넘기고 결과를 그대로 돌려주는 세 줄짜리
어댑터다(`lib/api-v1.ts`의 `apiRoute`). **어댑터가 두꺼워지기 시작하면 웹과 앱의 규칙이
갈라지기 시작한 것이다** — 그때는 어댑터가 아니라 액션을 고친다.

---

## 1. 계약

### 요청

```http
POST /api/v1/<domain>/<action>
Authorization: Bearer <supabase access_token>
Accept-Language: ko            // 또는 en. 에러 문구의 언어를 정한다
Content-Type: application/json

{ ...본문... }
```

- **전부 POST다.** 조회도 POST다(`orgs/list`, `profile/me`처럼 본문이 없으면 `{}`를 보낸다).
  `/api/v1` 전체가 한 모양이면 Swift 클라이언트가 메서드 분기 없이 함수 하나로 끝난다.
- **토큰은 `supabase-swift`가 관리한다.** 로그인·갱신은 앱이 Supabase Auth와 직접 하고,
  거기서 나온 `session.accessToken`을 여기에 싣는다. 이 계층은 토큰을 발급하지 않는다.
- **`Accept-Language`를 반드시 보낼 것.** 안 보내면 서버가 한국어로 답한다
  (`lib/negotiate-locale.ts`). 액션이 던지는 에러 문구가 그대로 사용자에게 보이므로
  이 헤더 하나가 앱 전체의 에러 언어를 정한다.

### 응답

```ts
type ApiResponse<T> = { success: true; data: T } | { success: false; error: string };
```

**업무 오류도 HTTP 200이다.** "이 조직의 멤버가 아니에요", "제목을 입력해 주세요" 같은 것은
전부 `200 + {success:false, error}`로 온다 — 웹이 이미 그렇게 동작하고, 상태 코드로 갈래를
하나 더 만들면 두 클라이언트가 다른 규칙을 갖게 된다.

> ⚠️ **Swift 디코더가 상태 코드만 보고 넘어가면 에러를 통째로 놓친다.** 반드시 판별
> 유니온으로 읽을 것. 200을 성공으로 단정하는 코드는 이 API에서 반드시 틀린다.

상태 코드가 갈리는 경우는 셋뿐이다:

| 코드 | 언제 | 앱이 할 일 |
|---|---|---|
| `401` | 토큰이 없거나·위조·만료 | 토큰 갱신 후 재시도. 그래도 401이면 로그아웃 |
| `429` | 분당 120회 초과 | `Retry-After`(초)만큼 쉬었다 재시도 |
| `400` | 본문이 JSON이 아님 | **클라이언트 버그다.** 재시도하지 말 것 |

`401`은 인증 확인이 액션에 닿기 전에 어댑터에서 먼저 난다(`getAuthUser()`). 액션이 던지는
문구를 문자열로 맞춰 보면 로케일마다 깨지기 때문이다.

### 제한

분당 **120회 / 계정**. 고정 창이고 `Retry-After: 60`이 함께 온다.
사람이 손으로는 못 넘는 값이라, 걸린다면 재시도 루프를 의심할 것.
자세한 이유는 `supabase/migrations/20260908130018_api_rate_limit.sql`.

### 버저닝

**`v1` 경로를 깨지 않는다.** 웹은 배포하면 모두가 즉시 새 버전이지만 앱은 심사 + 사용자의
업데이트를 거쳐야 해서 구버전이 몇 달씩 살아 있다. 응답에 필드를 **더하는 것**은 안전하고
(Swift 디코더가 모르는 키를 무시하므로), 이름을 바꾸거나 빼는 것은 `v2`를 새로 파야 한다.

---

## 2. 엔드포인트

`T`는 `types/db.ts`의 타입이다. 본문이 `{}`인 것은 인증만으로 답이 정해지는 조회다.

### todos

| 경로 | 본문 | `data` |
|---|---|---|
| `todos/list` | `{ orgId }` | `{ todos: Todo[]; doneTotals: Record<userId, number> }` |
| `todos/create` | `{ orgId, title, ownerId?, dueDate?, id? }` | `Todo` |
| `todos/setStatus` | `{ todoId, status: 'todo'\|'doing'\|'done' }` | `Todo` |
| `todos/update` | `{ todoId, patch: { title?, dueDate?, ownerId? } }` | `Todo` |
| `todos/reorder` | `{ todoId, position: number }` | `Todo` |
| `todos/delete` | `{ todoId }` | `null` |
| `todos/restore` | `{ todoId }` | `null` |
| `todos/addNote` | `{ todoId, content }` | `TodoNote` |
| `todos/updateNote` | `{ noteId, content }` | `TodoNote` |
| `todos/deleteNote` | `{ noteId }` | `null` |
| `todos/handleForMember` | `{ todoId, note }` | `{ todo: Todo; note: TodoNote }` |
| `todos/acknowledge` | `{ todoId }` | `Todo` — 남이 끝낸 내 할 일 확인(주인만). 확인할 거리가 아니면 그대로 돌려준다 |
| `todos/give` | `{ todoId, toUserId, note? }` | `{ todo: Todo; note: TodoNote \| null }` |
| `todos/join` | `{ todoId }` | `null` |
| `todos/leave` | `{ todoId }` | `null` |
| `todos/search` | `{ orgId, query?, ownerId? }` | `TodoSearchHit[]` (`Todo & { matched_note }`) |
| `todos/frequent` | `{ orgId }` | `Record<userId, { title; count }[]>` |

- `todos/create`의 **`id`는 클라이언트가 정해서 보낸다.** 낙관적으로 그린 카드와 같은 id로
  저장해야 뒤이어 도착하는 실시간 INSERT가 같은 행으로 인식돼 카드가 둘로 늘지 않는다.
- `todos/list`는 **유계다.** 미완료는 전부, 완료는 **주인별 최근 20개**만 온다. 그보다
  오래된 완료는 `doneTotals`(주인별 완료 **총** 개수)에서 받은 개수를 빼서 숫자로만 안다.
- `dueDate`는 `YYYY-MM-DD` 또는 `null`.
- `todos/give`는 할 일을 다른 팀원 컬럼의 **맨 위로** 옮긴다. 할 수 있는 사람은 지우기와
  같다(주인 · 만든 사람 · 방장/관리자), 끝낸 할 일은 못 넘긴다. 받는 사람이 같이하기
  참여자였으면 참여가 풀린다. `Todo.given_by`가 `owner_id`와 다르면 카드에 "OOO이 넘김"을
  띄운다 — 이때는 "부탁" 배지(`created_by`)보다 이쪽이 우선이다.
- `todos/update`의 `ownerId`도 같은 규칙으로 동작한다(내부에서 `todos/give`와 같은 함수를 탄다).
- `todos/update`의 `title`·`dueDate`도 **주인 · 만든 사람 · 방장/관리자만** 고칠 수 있다.
  보내지 않은 칸은 건드리지 않으므로 **바꾼 칸만 보낼 것** — 마감만 바꾸면서 제목까지 실으면
  그 사이 남이 고친 제목을 덮어쓴다.
- `todos/setStatus`로 **남의 할 일을 `done`으로 바꿀 수 없다**(메모 필수인 `todos/handleForMember`로
  보낼 것). 완료를 되돌리는 건 누구나 된다.
- `todos/search`는 **완료한 것까지** 제목과 메모에서 찾는다(최근에 바뀐 순, 50개까지).
  메모에서 걸리면 `matched_note`에 그 메모가 실린다. `ownerId`만 주고 `query`를 비우면
  그 사람의 최근 할 일이 온다. 둘 다 비우면 빈 배열이다.
- `todos/frequent`는 사람별로 최근 90일 동안 같은 제목으로 **3번 이상 끝낸** 일이다
  (많이 한 순, 사람당 8개까지). 묶는 규칙은 `lib/frequent-todos.ts` — 띄어쓰기·대소문자·끝
  문장부호만 무시한다. 지금 남아 있는 일을 빼는 건 클라이언트가 한다.
- `todos/handleForMember`는 이미 끝난 할 일이면 실패한다. 완료 표시와 메모가 한 트랜잭션이다.

### bootstrap — 앱을 열 때 한 번

| 경로 | 본문 | `data` |
|---|---|---|
| `bootstrap` | `{ orgId?: string\|null }` | `{ orgs, invites, profile, orgId: string\|null, board: { todos, doneTotals }\|null, members: MemberSummary[]\|null }` |

- `orgs/list` · `orgs/myInvites` · `profile/me` · `todos/list` · `orgs/members`를 **한 요청으로** 묶은 것이다.
  값의 모양은 각 경로와 같다(`invites`는 `pending`만).
- `orgId`는 마지막으로 보던 조직. 목록에 없으면 첫 조직으로 떨어지고, 응답의 `orgId`가 실제로 읽은 조직이다.
- `board`·`members`가 `null`이면 그 조직만 `todos/list`·`orgs/members`로 다시 읽을 것. 목록·프로필을 못 읽으면 요청 전체가 실패한다.

### orgs

| 경로 | 본문 | `data` |
|---|---|---|
| `orgs/list` | `{}` | `(Organization & { role, member_count })[]` |
| `orgs/create` | `{ name }` | `Organization` |
| `orgs/members` | `{ orgId }` | `MemberSummary[]` |
| `orgs/rename` | `{ orgId, name }` | `null` |
| `orgs/updateImage` | `{ orgId, imageUrl: string\|null }` | `null` |
| `orgs/updateMemberOrder` | `{ orgId, orderedUserIds: string[] }` | `null` |
| `orgs/updateMemberRole` | `{ orgId, userId, role: 'admin'\|'member' }` | `null` |
| `orgs/removeMember` | `{ orgId, userId }` | `null` |
| `orgs/transferOwnership` | `{ orgId, newOwnerId }` | `null` |
| `orgs/delete` | `{ orgId }` | `null` |
| `orgs/invite` | `{ orgId, target }` — 이메일 또는 `@아이디`(옛 앱은 `email` 키, 둘 다 받는다) | `OrgInvite & { registered: boolean }` |
| `orgs/invites` | `{ orgId }` | `(OrgInvite & { registered })[]` |
| `orgs/myInvites` | `{}` | `OrgInvite[]` |
| `orgs/respondToInvite` | `{ inviteId, accept: boolean }` | `{ orgId: string\|null }` |
| `orgs/revokeInvite` | `{ inviteId }` | `null` |
| `orgs/inviteLink` | `{ orgId }` | `{ code, expires_at }\|null` |
| `orgs/createInviteLink` | `{ orgId, renew?: boolean }` | `{ code, expires_at }` |
| `orgs/revokeInviteLink` | `{ orgId }` | `null` |
| `orgs/previewInviteCode` | `{ code }` | `{ org_id, org_name, org_image_url: string\|null, member_count, inviter_name: string\|null, already_member }` |
| `orgs/joinByCode` | `{ code }` | `{ orgId, joined: boolean }` |

- **초대 링크**의 주소는 `{사이트}/join/<code>`이고 코드만 쳐도 같다. `code`에는 링크를 통째로 보내도 된다.
  조직마다 하나, 7일 동안 산다. 보기·만들기·끄기는 방장·관리자만. `renew: true`면 옛 코드가 바로 죽는다.
  `joinByCode`는 수락 대기 없이 멤버가 된다. 이미 멤버면 `joined: false`로 성공한다.

- `OrgInvite.email`은 **화면에 적을 받는 사람**이다 — 아이디 초대면 `@아이디`가 실린다(DB 칸은 비어 있다).
  옛 앱이 이 칸을 문자열로 읽어서, 비우면 초대 목록 디코딩이 통째로 실패한다. `inviteeId`는 받는 사람 계정(없을 수 있다).
- `Profile.handle` — 겹치지 않는 @아이디(앞의 @ 없이 소문자, 3~20자 `[a-z0-9_.]`, 첫 글자 영문·숫자). 정하지 않았으면 `null`.
  가입할 때 `signUp`의 `data.handle`로 보내면 트리거가 넣는다 — 형식이 틀리거나 이미 쓰이면 조용히 비워 두므로,
  앱은 로그인 뒤 `handle == null`이면 「아이디 정하기」를 띄운다. 이미 쓰이면 `profile/update`가 `handleTaken`.

- **`registered`는 "이 이메일로 가입한 계정이 있는가"다.** 이 앱은 초대 메일을 보내지
  않으므로, `false`면 앱이 사용자에게 "직접 알려 주세요"를 띄우고 공유 시트를 열어 줘야 한다.
- `orgs/delete`는 이 API에서 **유일하게 소프트 삭제가 아니다.** cascade로 그 조직의 할 일·
  메모·일정·가계부가 함께 사라진다. 확인 두 단계 없이 부르지 말 것.

### events — iOS 1.0 호환용

웹과 iOS 1.1부터는 달력을 쓰지 않는다(2026-12-18). 이미 나가 있는 1.0이 부르므로 남겨 둔다 —
새 클라이언트에서 쓰지 말 것.

| 경로 | 본문 | `data` |
|---|---|---|
| `events/list` | `{ orgId }` | `OrgEvent[]` |
| `events/create` | `{ orgId, title, color, startDate, endDate }` | `OrgEvent` |
| `events/update` | `{ eventId, patch: { title?, color?, startDate?, endDate? } }` | `OrgEvent` |
| `events/delete` | `{ eventId }` | `null` |
| `events/restore` | `{ eventId }` | `null` |

- `color`는 색 값이 아니라 **키 문자열**이다. 실제 값은 웹의 `lib/event-colors.ts`에 있고,
  Swift 쪽에도 같은 키로 표를 만든다.
- 시작·끝을 거꾸로 넣으면 **막지 않고 뒤집어서 저장한다.**

### ledger — iOS 1.0 호환용

`events`와 같다 — 가계부는 웹·iOS 1.1부터 없다. 1.0을 위해서만 남긴다.

| 경로 | 본문 | `data` |
|---|---|---|
| `ledger/list` | `{ orgId, month: 'YYYY-MM' }` | `LedgerEntry[]` |
| `ledger/create` | `{ orgId, amount, title, spentOn, payerId? }` | `LedgerEntry` |
| `ledger/delete` | `{ id }` | `{ id }` |
| `ledger/restore` | `{ id }` | `LedgerEntry` |

- `amount`는 **원 단위 정수**다(소수점 없음, 0·음수 불가, 상한 1조).
  Swift에서 `Double`로 받지 말 것 — 합계에 오차가 쌓인다. `Int64`다.
- `spentOn`은 `created_at`과 다르다. 어제 쓴 걸 오늘 적는 게 정상 흐름이다.
- 합계는 서버가 주지 않는다. **클라이언트가 낸다** — 어차피 그 달 행을 전부 받는다.

### profile / account

| 경로 | 본문 | `data` |
|---|---|---|
| `profile/me` | `{}` | `Profile` |
| `profile/update` | `{ displayName?, handle?, avatarUrl?, theme?, locale?, showDone?, showLedger?, showCalendar?, notifyMyTodos?, notifyOrg?, notifyTeamTodos? }` | `Profile` |
| `devices/register` | `{ token }` (APNs 16진수) | `null` |
| `devices/unregister` | `{ token }` | `null` |
| `account/delete` | `{}` | `null` |

### billing (todolight Pro)

| 경로 | 본문 | `data` |
|---|---|---|
| `billing/me` | `{}` | `{ active, source: "apple"\|"web"\|"grant"\|null, productId, expiresAt, orgLimit: number\|null, orgsUsed }` — `orgLimit` `null`이면 조직 수 제한 없음 |
| `billing/orgPlan` | `{ orgId }` | `{ seatLimit: number\|null, seatsUsed }` — `null`이면 제한 없음 |
| `billing/appleSync` | `{ signedTransaction }` (StoreKit 2 JWS) | `billing/me`와 같은 모양 |

- 무료 조직은 멤버 + 대기 중 초대가 **5명**까지. 방장이 Pro면 제한이 없다. `orgs/invite`가 같은 규칙으로 막는다.
- `appleSync`는 서버가 Apple 인증서 사슬로 서명을 검증하고, 거래의 `appAccountToken`이 요청자 id일 때만 반영한다.
  앱은 구매할 때 `appAccountToken`에 사용자 id를 넣어야 한다.
- 갱신·만료·환불은 App Store 서버 알림 V2가 `/api/billing/apple-notifications`(인증 없음, 서명으로 검증)로 알려 준다.

- **`account/delete`는 되돌릴 수 없다.** App Store 5.1.1(v)가 요구하는 경로이고,
  성공하면 그 토큰은 더 이상 쓸 수 없다 — 앱은 즉시 로컬 세션을 지우고 로그인 화면으로 간다.
  방장인 조직의 소유권 이양과 혼자인 조직 삭제까지 서버가 알아서 한다.
- `avatarUrl`은 **우리 Storage의 `avatars/{userId}/` 아래**를 가리켜야 한다(서버가 검증한다).
  업로드 자체는 이 API가 아니라 Supabase Storage에 직접 한다.

---

## 3. 이 API를 거치지 않는 것

앱이 Supabase와 **직접** 이야기하는 자리가 셋 있다. 이걸 `/api/v1`로 끌어오면 Vercel
콜드 스타트가 자주 도는 경로에 얹힌다.

| | 어디로 | 왜 |
|---|---|---|
| 로그인·토큰 갱신 | Supabase Auth (`supabase-swift`) | 이 계층은 토큰을 발급하지 않는다 |
| 실시간 구독 | Supabase Realtime 웹소켓 | Vercel을 경유할 이유가 없다 |
| 사진 업로드 | Supabase Storage | 바이트를 서버리스 함수로 통과시킬 이유가 없다 |

읽기를 RLS 직결로 둘지 이 API로 받을지는 **아직 정하지 않았다** — 계획서 §2는 직결을
권한다(콜드 스타트를 피한다). 정하면 이 절을 고칠 것.

---

## 4. 아직 없는 것

- `devices/register` — APNs 토큰 등록(계획서 §7, M4)
- 읽기 경로의 ETag/If-None-Match — 위젯이 분 단위로 같은 답을 받아 오게 되면 그때
