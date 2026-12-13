# App Store Connect 입력 자료

`docs/ios-release.md` 3·6·7절에서 채우는 칸을 그대로 옮겨 붙일 수 있게 모았다.
글자 수 제한은 App Store Connect 기준이다(이름·부제 30자, 프로모션 텍스트 170자, 키워드 100자).
**데모 계정 비밀번호는 이 문서에 적지 않는다** — App Store Connect의 로그인 정보 칸에만 넣는다.

## 공통

> 앱 이름: 한국어·일본어는 `todolight`. 영어·중국어는 `todolight`가 다른 앱에 이미 쓰여서 `todolight: …` 형식으로 저장했다.

| 칸 | 값 |
|---|---|
| 기본 언어 | 한국어 (현지화 추가: English (U.S.) · 日本語 · 简体中文) |
| 카테고리 | 기본 **생산성**, 보조 **비즈니스** |
| 저작권 | `2026 todolight` |
| 지원 URL | <https://todolight.vercel.app/support> |
| 마케팅 URL | <https://todolight.vercel.app> |
| 개인정보 처리방침 URL | <https://todolight.vercel.app/legal/privacy> |
| 이용약관(EULA) | 표준 Apple EULA 그대로 두고, 설명 끝에 이용약관 링크를 적는다(아래 설명에 들어 있다) |
| 연령 등급 | 설문 전부 「없음」/「아니요」 → **4+**. 사용자 간 소통은 같은 조직 안의 메모뿐이고 공개 채팅·웹 열람 없음 |
| 콘텐츠 권한 | 제3자 콘텐츠 없음 |
| 수출 규정 | `ITSAppUsesNonExemptEncryption = false`라 묻지 않는다 |
| 가격 | 무료 (앱 내 구입: todolight Pro 구독) |
| 판매 국가 | 중국 본토(ICP 등록 필요) · EU 27개국(DSA 거래자 신고 시 주소 공개) · 러시아 · 벨라루스(결제 불가) 제외. 나머지는 연다 |

### App Privacy 설문

`ios/TodoLight/TodoLight/Resources/PrivacyInfo.xcprivacy`와 같아야 한다.
**추적: 안 함.** 아래 6개 모두 「사용자에게 연결됨 · 앱 기능 · 추적에 사용 안 함」.

| 분류 | 항목 |
|---|---|
| 연락처 정보 | 이메일 주소, 이름 |
| 사용자 콘텐츠 | 사진 또는 비디오(프로필 사진·조직 아이콘), 기타 사용자 콘텐츠(할 일·메모·일정·가계부) |
| 식별자 | 사용자 ID |
| 구입 항목 | 구입 내역 |

---

## 한국어

**이름** `todolight`
**부제** `팀이 함께 보는 할 일 보드`

**프로모션 텍스트**
```
팀원 모두의 할 일을 한 화면에서. 남의 일을 대신 끝내고 메모를 남기면 바로 모두에게 보여요.
```

**설명**
```
todolight는 팀이 서로의 할 일을 한 화면에서 보는 공유 투두 보드예요.

방장이 팀원을 초대하고, 수락하면 같은 조직이 돼요. 그때부터 모두의 할 일 목록이 옆으로 나란히 놓이고, 누가 무엇을 들고 있는지 좌우로 밀며 한눈에 볼 수 있어요.

■ 서로의 보드를 공유
· 멤버별 컬럼 — 내 할 일이 늘 첫 번째
· 지난 마감 → 오늘 → 나중 순으로 급한 것부터
· 바뀌는 즉시 모든 기기에 실시간으로 반영

■ 대신 처리하고, 넘기고, 같이하기
· 팀원의 할 일을 대신 끝내고 메모 한 줄 남기기
· 내 할 일을 팀원에게 넘기기
· 한 할 일을 여럿이 같이하기
· 실수로 지워도 바로 되돌리기

■ 달력과 가계부
· 달력에서 언제 일이 몰려 있는지 보고 팀 일정 함께 적기
· 팀이 쓴 돈을 달마다 적고 합계 보기

■ 위젯과 알림
· 홈 화면·잠금화면 위젯으로 앱을 열지 않고 확인
· 내 할 일이 바뀌거나 오늘 마감이 있으면 알림

■ todolight Pro
무료로 조직 3개, 조직당 5명까지 쓸 수 있어요. Pro를 쓰면 내가 방장인 조직의 인원 제한과 참여할 수 있는 조직 수 제한이 없어져요.
· 1개월 · 3개월 · 6개월 · 12개월 자동 갱신 구독
· 결제는 구입 확인 시 Apple ID 계정으로 청구돼요
· 기간이 끝나기 24시간 전까지 해지하지 않으면 같은 기간으로 자동 갱신돼요
· 구입 후 App Store 계정 설정에서 언제든 관리·해지할 수 있어요

이용약관: https://todolight.vercel.app/legal/terms
개인정보 처리방침: https://todolight.vercel.app/legal/privacy
```

**키워드**
```
투두,할일,팀,공유,협업,체크리스트,업무,일정,달력,가계부,위젯,가족,동아리,메모,플래너
```

**이번 버전의 새로운 기능**
```
todolight 첫 버전이에요.
```

---

## English (U.S.)

**Name** `todolight: Team To-Do Board`
**Subtitle** `Share tasks, finish together`

**Promotional Text**
```
Everyone's to-dos on one screen. Finish a teammate's task, leave a note, and the whole team sees it instantly.
```

**Description**
```
todolight is a shared to-do board where your team sees everyone's tasks on one screen.

The owner invites teammates, and once they accept, you're in the same team. From then on everyone's list sits side by side — swipe to see who's holding what.

■ Share each other's boards
· One column per member — yours always comes first
· Sorted by urgency: overdue → today → later
· Every change syncs to every device in real time

■ Handle, hand off, do it together
· Finish a teammate's task for them and leave a note
· Hand your task off to someone else
· Work on one task together
· Deleted by mistake? Undo right away

■ Calendar and expenses
· See when work piles up and add team events
· Log what the team spends each month and see the total

■ Widgets and notifications
· Check your list from Home Screen and Lock Screen widgets
· Get notified when your tasks change or something is due today

■ todolight Pro
Free accounts can be in 3 teams with up to 5 people each. With Pro, teams you own have no member limit and you can join any number of teams.
· Auto-renewing subscriptions: 1, 3, 6, or 12 months
· Payment is charged to your Apple ID account at confirmation of purchase
· The subscription renews for the same period unless cancelled at least 24 hours before the end of the current period
· Manage or cancel anytime in your App Store account settings

Terms of Use: https://todolight.vercel.app/legal/terms
Privacy Policy: https://todolight.vercel.app/legal/privacy
```

**Keywords**
```
todo,tasks,team,shared,checklist,collaboration,planner,calendar,expense,widget,family,group,list
```

**What's New in This Version**
```
The first release of todolight.
```

---

## 日本語

**名前** `todolight`
**サブタイトル** `チームで共有するタスクボード`

**プロモーション用テキスト**
```
メンバー全員のタスクを一つの画面に。代わりに対応してメモを残すと、すぐに全員に伝わります。
```

**説明**
```
todolightは、チームのみんなのタスクを一つの画面で見られる共有ToDoボードです。

オーナーがメンバーを招待し、承認すると同じチームになります。それからは全員のタスクが横に並び、左右にスワイプして誰が何を抱えているかひと目でわかります。

■ お互いのボードを共有
・メンバーごとの列 — 自分のタスクがいつも最初
・期限切れ → 今日 → あとで の順に急ぐものから
・変更はすべての端末にリアルタイムで反映

■ 代わりに対応・渡す・一緒にやる
・メンバーのタスクを代わりに終わらせてメモを残す
・自分のタスクをメンバーに渡す
・一つのタスクを何人かで一緒にやる
・間違えて消してもすぐに元に戻せる

■ カレンダーと支出
・カレンダーで仕事が集中する日を確認し、チームの予定も記録
・チームが使ったお金を月ごとに記録して合計を確認

■ ウィジェットと通知
・ホーム画面・ロック画面のウィジェットでアプリを開かずに確認
・自分のタスクが変わったときや今日が期限のときに通知

■ todolight Pro
無料ではチーム3つ、1チーム5人まで使えます。Proにすると、自分がオーナーのチームの人数制限と、参加できるチーム数の制限がなくなります。
・1か月・3か月・6か月・12か月の自動更新サブスクリプション
・購入確定時にApple IDアカウントに請求されます
・期間終了の24時間前までに解約しない限り、同じ期間で自動更新されます
・購入後はApp Storeのアカウント設定からいつでも管理・解約できます

利用規約: https://todolight.vercel.app/legal/terms
プライバシーポリシー: https://todolight.vercel.app/legal/privacy
```

**キーワード**
```
ToDo,タスク,チーム,共有,チェックリスト,共同作業,予定,カレンダー,支出,ウィジェット,家族,メモ
```

**このバージョンの新機能**
```
todolightの最初のバージョンです。
```

---

## 简体中文

**名称** `todolight: 团队待办看板`
**副标题** `共享待办，一起完成`

**推广文本**
```
所有成员的待办都在一个页面上。代为处理并留下备注，大家马上就能看到。
```

**描述**
```
todolight 是一个共享待办看板，让团队在一个页面上看到每个人的待办。

所有者邀请成员，接受后就进入同一个团队。从那时起，所有人的待办并排显示，左右滑动就能一眼看出谁在做什么。

■ 共享彼此的看板
· 每位成员一列 — 你自己的永远在第一列
· 按紧急程度排序：已逾期 → 今天 → 以后
· 所有更改实时同步到每台设备

■ 代为处理、转交、一起做
· 替成员完成待办并留下备注
· 把自己的待办转交给其他成员
· 几个人一起做同一件事
· 误删了也能立即撤销

■ 日历和支出
· 在日历上查看工作集中在哪几天，并记录团队日程
· 按月记录团队支出并查看合计

■ 小组件和通知
· 通过主屏幕和锁定屏幕小组件，不打开应用也能查看
· 你的待办有变化或今天截止时收到通知

■ todolight Pro
免费账号最多可加入 3 个团队，每个团队最多 5 人。升级 Pro 后，你作为所有者的团队不再有人数限制，可加入的团队数量也不再受限。
· 1 个月、3 个月、6 个月、12 个月自动续期订阅
· 确认购买后将从 Apple ID 账户扣款
· 除非在当前周期结束前至少 24 小时取消，订阅将按相同周期自动续期
· 购买后可随时在 App Store 账户设置中管理或取消

服务条款：https://todolight.vercel.app/legal/terms
隐私政策：https://todolight.vercel.app/legal/privacy
```

**关键词**
```
待办,任务,团队,共享,清单,协作,日程,日历,支出,小组件,家庭,备忘,计划
```

**此版本的新内容**
```
todolight 的第一个版本。
```

---

## 구독 현지화

구독 그룹 **todolight Pro** → 앱 스토어 현지화(그룹 표시 이름), 각 상품 → 현지화(표시 이름 · 설명 45자).

| | 한국어 | English | 日本語 | 简体中文 |
|---|---|---|---|---|
| 그룹 표시 이름 | todolight Pro | todolight Pro | todolight Pro | todolight Pro |
| monthly 이름 | Pro 1개월 | Pro Monthly | Pro 1か月 | Pro 1 个月 |
| quarterly 이름 | Pro 3개월 | Pro 3 Months | Pro 3か月 | Pro 3 个月 |
| halfyear 이름 | Pro 6개월 | Pro 6 Months | Pro 6か月 | Pro 6 个月 |
| yearly 이름 | Pro 12개월 | Pro Yearly | Pro 12か月 | Pro 12 个月 |
| 설명(4개 공통) | 인원 제한 없는 조직, 조직 수 제한 없음 | No member limit, join unlimited teams | 人数制限なし・チーム数制限なし | 团队不限人数，可加入的团队不限数量 |

**설정**: 4개 모두 레벨 1(기간만 다른 같은 기능) · 가족 공유 **끔** · 멀티시트(대량) 구입 **끔** — Pro가 구매한 계정에만 붙어서 남에게 나눠 줄 수 없다 ·
1년 상품의 「12개월 약정 월간 요금」은 안 쓴다(코드에 없는 결제 방식) · 구독 판매 국가는 기본값(앱이 막힌 곳에선 어차피 못 산다).

**심사용 스크린샷**(상품마다 1장 필요): 시뮬레이터에서 내 설정 → todolight Pro 시트를 ⌘S로 찍어 넷 다 같은 그림을 올린다.
**심사 메모**(상품마다): `Shown from Settings → todolight Pro. Purchasable with a sandbox account.`

---

## App Review 정보

**로그인 정보** — 사용자 이름 `appreview@todolight.app`, 비밀번호는 따로 받은 값.
이 계정은 Pro가 아니다(심사자가 샌드박스로 직접 구독해 볼 수 있게). 지우거나 Pro를 주지 말 것.

**연락처** — 이름·전화·이메일은 본인 것.

**메모(Notes)**
```
Thank you for reviewing todolight.

DEMO ACCOUNT
The demo account (Alex Kim) owns a team called "Demo Team" with two other members (Jordan Lee, Sam Park). It already has to-dos, notes, calendar events and expenses, so every screen has content.

WHAT TO TRY
- Board: swipe left/right to move between members' columns. Tap a card to open notes and actions (hand off, do it together). Checking a teammate's task asks for a short note — that is "handle it for them", the core feature.
- Bottom bar: switch between Board, Calendar and Expenses. The last item (avatar) opens the menu with team switching and Settings.
- Widgets: long-press the Home Screen → + → todolight → "My to-dos". It lists your top to-dos; tap a row to check it off without opening the app. Lock Screen widgets are also available.

INVITES
Invites are not sent by email. An invited person sees the invite inside the app after signing up with the invited address (avatar menu). Team → Invite shows this to the inviter before sending.

SUBSCRIPTION
Settings → todolight Pro shows the four auto-renewing plans (1, 3, 6, 12 months) with Restore Purchases, Terms of Use and Privacy Policy links. Pro removes the member limit (5 per team) and the team limit (3 per person). The demo account is on the free plan so the purchase can be tested with a sandbox account.

ACCOUNT DELETION
Settings → scroll to the bottom → Delete account.
```

---

## 스크린샷 (6.9" — iPhone 16 Pro Max 시뮬레이터, ⌘S)

데모 계정으로 로그인해 찍는다. 기기 언어를 바꿔 언어마다 한 벌씩(최소 한국어·영어).
상단 캡션을 얹을 거면 아래 문구를 쓴다.

| # | 화면 | 한국어 | English | 日本語 | 简体中文 |
|---|---|---|---|---|---|
| 1 | 보드(Alex 컬럼, 카드 하나 펼침) | 팀의 할 일을 한 화면에서 | Your team's to-dos, one screen | チームのタスクを一つの画面で | 团队待办，一屏尽览 |
| 2 | 보드를 밀어 Jordan 컬럼 | 밀어서 팀원의 보드로 | Swipe to a teammate's board | スワイプでメンバーのボードへ | 滑动查看成员看板 |
| 3 | 대신 처리 시트(메모 입력) | 대신 끝내고 한 줄 남기기 | Finish it for them, leave a note | 代わりに終わらせてひと言 | 替TA完成，留句备注 |
| 4 | 달력(기간 일정 띠가 보이게) | 언제 몰려 있는지 달력으로 | See when work piles up | 忙しい日をカレンダーで | 在日历上看忙碌时段 |
| 5 | 홈 화면 위젯 | 앱을 열지 않고 위젯으로 | Check it from your widget | ウィジェットでさっと確認 | 小组件随时查看 |
