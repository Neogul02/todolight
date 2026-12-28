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
| 가격 | 무료. **첫 버전은 앱 내 구입 없이 낸다** — 사업자등록 전이라 유료 앱 계약(세금 양식)을 마칠 수 없다. todolight Pro 구독은 그 뒤 버전에서 붙인다 |
| 판매 국가 | 175개 중 **145개** 연다. 닫는 30개: 중국 본토(ICP 등록 필요) · EU 27개국(DSA 거래자 신고 시 주소 공개) · 러시아 · 벨라루스(결제 불가). 영국·스위스·노르웨이·아이슬란드·튀르키예·우크라이나·몰도바·세르비아·몬테네그로·보스니아 헤르체고비나·북마케도니아·알바니아·코소보는 EU가 아니라 연다(2026-12-13 반영) |

### App Privacy 설문

`ios/TodoLight/TodoLight/Resources/PrivacyInfo.xcprivacy`와 같아야 한다.
**추적: 안 함.** 아래 6개 모두 「사용자에게 연결됨 · 앱 기능 · 추적에 사용 안 함」.

| 분류 | 항목 |
|---|---|
| 연락처 정보 | 이메일 주소, 이름 |
| 사용자 콘텐츠 | 사진 또는 비디오(프로필 사진·조직 아이콘), 기타 사용자 콘텐츠(할 일·메모) |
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
todolight는 팀이 서로의 할 일을 한 화면에서 보는 투두 보드예요.

· 팀원 초대 → 서로의 할 일을 나란히 보기
· 팀원 일을 대신 끝내고 메모 한 줄 남기기
· 내 할 일 넘기기, 여럿이 같이하기
· 끝낸 일까지 검색
· 홈 화면·잠금화면 위젯과 알림

이용약관: https://todolight.vercel.app/legal/terms
개인정보 처리방침: https://todolight.vercel.app/legal/privacy
```

**키워드**
```
투두,할일,팀,공유,협업,체크리스트,업무,할일목록,검색,위젯,가족,동아리,메모,플래너
```

**이번 버전의 새로운 기능**
```
· 초대 링크 — 링크나 코드를 보내면 받은 사람이 바로 팀에 들어와요
· 잠금화면에 크게 띄우기 — 설정에서 켜면 맨 위 할 일 네 개가 잠금화면에 떠요. 눌러서 바로 끝낼 수 있어요
· 프로필 사진 — 올리기 전에 동그라미에 맞춰 옮기고 키울 수 있고, 팀원 사진을 누르면 크게 보여요
· 멤버 순서 — 조직 화면에서 보고 싶은 순서로 바꿀 수 있어요
· 잠금화면 위젯의 글자가 칸에 맞게 커졌어요
· 체크와 지우기 버튼을 누르기 쉬워졌어요
· 바꾼 프로필 사진이 늦게 보이던 문제와 배경빛이 끊겨 보이던 문제를 고쳤어요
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
todolight is a to-do board where your team sees everyone's tasks on one screen.

· Invite teammates and see each other's lists side by side
· Finish a teammate's task for them and leave a note
· Hand off a task, or do it together
· Search everything, finished tasks included
· Home Screen and Lock Screen widgets, plus notifications

Terms of Use: https://todolight.vercel.app/legal/terms
Privacy Policy: https://todolight.vercel.app/legal/privacy
```

**Keywords**
```
todo,tasks,team,shared,checklist,collaboration,planner,search,notes,widget,family,group,list
```

**What's New in This Version**
```
· Invite links: send a link or a code, and teammates join right away
· Show big on Lock Screen: turn it on in Settings to pin your top four to-dos to the Lock Screen, and tap one to finish it
· Profile photos: move and zoom your photo to fit the circle before uploading, and tap a teammate's photo to see it larger
· Member order: arrange teammates the way you like on the org screen
· Larger text in the Lock Screen widget
· Check and delete buttons are easier to tap
· Fixed new profile photos showing up late, and a hard edge in the background glow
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
todolightは、チームのタスクを一つの画面で見られるToDoボードです。

・メンバーを招待して、お互いのタスクを並べて表示
・メンバーのタスクを代わりに終わらせてメモを残す
・タスクを渡す、一緒にやる
・完了したタスクも検索
・ホーム画面・ロック画面のウィジェットと通知

利用規約: https://todolight.vercel.app/legal/terms
プライバシーポリシー: https://todolight.vercel.app/legal/privacy
```

**キーワード**
```
ToDo,タスク,チーム,共有,チェックリスト,共同作業,検索,ウィジェット,家族,メモ,やること
```

**このバージョンの新機能**
```
・招待リンク — リンクかコードを送ると、受け取った人がすぐにチームに参加できます
・ロック画面に大きく表示 — 設定でオンにすると、上から4つのタスクがロック画面に表示されます。タップしてすぐに完了できます
・プロフィール写真 — アップロード前に円に合わせて移動・拡大でき、メンバーの写真をタップすると大きく表示されます
・メンバーの並び順 — チーム画面で好きな順番に変えられます
・ロック画面ウィジェットの文字が大きくなりました
・チェックと削除のボタンが押しやすくなりました
・プロフィール写真の反映が遅れる問題と、背景の光が途切れて見える問題を修正しました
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
todolight 是一个待办看板，让团队在一个页面上看到每个人的待办。

· 邀请成员，并排查看彼此的待办
· 替成员完成待办并留下备注
· 转交待办，或一起做
· 搜索所有待办，包括已完成的
· 主屏幕和锁定屏幕小组件，以及通知

服务条款：https://todolight.vercel.app/legal/terms
隐私政策：https://todolight.vercel.app/legal/privacy
```

**关键词**
```
待办,任务,团队,共享,清单,协作,搜索,小组件,家庭,备忘,计划
```

**此版本的新内容**
```
· 邀请链接 — 发送链接或邀请码，对方即可直接加入团队
· 在锁定屏幕上大字显示 — 在设置中开启后，最前面的四个待办会显示在锁定屏幕上，点一下即可完成
· 头像 — 上传前可移动和缩放照片以适应圆框，点按成员头像可查看大图
· 成员顺序 — 可在团队页面按自己的喜好排列
· 锁定屏幕小组件的文字更大了
· 勾选和删除按钮更容易点按
· 修复了更换头像后更新较慢，以及背景光晕边缘生硬的问题
```

---

## 구독 현지화

> **첫 버전에는 넣지 않는다.** 구독 4개는 App Store Connect에 「제출 준비 중」으로 만들어만 두고 심사에 올리지 않는다. 사업자등록 → 유료 앱 계약 활성화 뒤, 이 절과 설명 4개 언어에 Pro 단락(git 기록 참고)을 되살린다.

구독 그룹 **todolight Pro** → 앱 스토어 현지화(그룹 표시 이름), 각 상품 → 현지화(표시 이름 · 설명 45자).

| | 한국어 | English | 日本語 | 简体中文 |
|---|---|---|---|---|
| 그룹 표시 이름 | todolight Pro | todolight Pro | todolight Pro | todolight Pro |
| monthly 이름 | Pro 1개월 | Pro Monthly | Pro 1か月 | Pro 1 个月 |
| quarterly 이름 | Pro 3개월 | Pro 3 Months | Pro 3か月 | Pro 3 个月 |
| halfyear 이름 | Pro 6개월 | Pro 6 Months | Pro 6か月 | Pro 6 个月 |
| yearly 이름 | Pro 12개월 | Pro Yearly | Pro 12か月 | Pro 12 个月 |
| 설명(4개 공통) | 인원 제한 없는 조직, 조직 수 제한 없음 | No member limit, join unlimited teams | 人数制限なし・チーム数制限なし | 团队不限人数，可加入的团队不限数量 |

**설정**: 4개 모두 레벨 1(기간만 다른 같은 기능) · 가족 공유 **끔** · 멀티시트(대량) 구입 **끔**(4개 모두 「허용 안 함」, 구입처는 App Store만) — Pro가 구매한 계정에만 붙어서 남에게 나눠 줄 수 없다 ·
1년 상품의 「12개월 약정 월간 요금」은 비워 둔다(사용 가능 여부 미설정, 코드에 없는 결제 방식) · 구독 판매 국가는 기본값(앱이 막힌 곳에선 어차피 못 산다).

**심사용 스크린샷**(상품마다 1장 필요): 시뮬레이터에서 내 설정 → todolight Pro 시트를 ⌘S로 찍어 넷 다 같은 그림을 올린다.
**심사 메모**(상품마다): `Shown from Settings → todolight Pro. Purchasable with a sandbox account.`

---

## App Review 정보

**로그인 정보** — 사용자 이름 `appreview@todolight.app`, 비밀번호는 따로 받은 값.
이 계정은 지우지 말 것. (구독을 붙이는 버전부터는 Pro가 아니어야 한다 — 심사자가 샌드박스로 직접 구독해 볼 수 있게.)

**연락처** — 이름·전화·이메일은 본인 것.

**메모(Notes)**
```
Thank you for reviewing todolight.

DEMO ACCOUNT
The demo account (Alex Kim) owns a team called "Demo Team" with two other members (Jordan Lee, Sam Park). It already has to-dos and notes, so every screen has content.

WHAT TO TRY
- Board: swipe left/right to move between members' columns. Tap a card to open notes and actions (hand off, do it together). Checking a teammate's task asks for a short note — that is "handle it for them", the core feature.
- Bottom bar: Search finds to-dos (finished ones too) by title or note. The avatar opens the menu with team switching and Settings.
- Widgets: long-press the Home Screen → + → todolight → "My to-dos". It lists your top to-dos; tap a row to check it off without opening the app. Lock Screen widgets are also available.
- Live Activity: avatar menu → Settings → turn on "Show big on Lock Screen", then lock the phone. Your top four to-dos appear; tap a row to finish it. It is off by default and goes away after 8 hours.

INVITES
Avatar menu → Org → "Create invite link" makes a link and an 8-character code, valid for 7 days. Anyone signed in can open the link, or type the code under avatar menu → "Enter invite code", check the team and tap Join. Owners can also invite by email or @ID.
Invites are not sent by email. An invited person sees the invite inside the app after signing up with the invited address (avatar menu). Team → Invite shows this to the inviter before sending.

ACCOUNT DELETION
Settings → scroll to the bottom → Delete account.
```

---

## 스크린샷 (6.9" — iPhone 17 Pro Max 시뮬레이터, 1320x2868)

데모 계정으로 로그인해 찍는다. 기기 언어를 바꿔 언어마다 한 벌씩(최소 한국어·영어).
상단 캡션을 얹을 거면 아래 문구를 쓴다.

| # | 화면 | 한국어 | English | 日本語 | 简体中文 |
|---|---|---|---|---|---|
| 1 | 보드(Alex 컬럼, 카드 하나 펼침) | 팀의 할 일을 한 화면에서 | Your team's to-dos, one screen | チームのタスクを一つの画面で | 团队待办，一屏尽览 |
| 2 | 보드를 밀어 Jordan 컬럼 | 밀어서 팀원의 보드로 | Swipe to a teammate's board | スワイプでメンバーのボードへ | 滑动查看成员看板 |
| 3 | 대신 처리 시트(메모 입력) | 대신 끝내고 한 줄 남기기 | Finish it for them, leave a note | 代わりに終わらせてひと言 | 替TA完成，留句备注 |
| 4 | 검색 시트(결과 몇 줄) | 끝낸 일까지 바로 찾기 | Find any task, even done ones | 完了したタスクもすぐ検索 | 已完成的待办也能搜到 |
| 5 | 홈 화면 위젯 | 앱을 열지 않고 위젯으로 | Check it from your widget | ウィジェットでさっと確認 | 小组件随时查看 |
| 6 | 잠금화면 위젯(동그라미 숫자 + 직사각형 목록) | 잠금화면에서도 한눈에 | At a glance on your Lock Screen | ロック画面でもひと目で | 锁屏也能一眼看到 |
