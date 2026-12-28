import type { Locale } from '@/lib/locales';

/**
 * 이용약관과 개인정보 처리방침의 본문.
 *
 * **`messages/*.json`에 넣지 않는다.** 저기는 버튼·라벨처럼 짧은 조각을 담는 곳이고,
 * 이건 문단으로 읽고 문단으로 고치는 글이다. JSON에 넣으면 한 문장 고치려고 이스케이프된
 * 한 줄을 헤집게 되고, 무엇보다 **두 언어의 문단이 1:1로 붙어 있어야** 한쪽만 고치는
 * 사고가 안 난다.
 *
 * 이 글이 있어야 하는 이유는 두 가지다:
 * - App Store 심사 제출에 **개인정보 처리방침 URL이 필수**다(App Store Connect 필수 입력).
 * - 앱 안에서도 닿을 수 있어야 한다 — 가입 화면에만 두면 이미 쓰고 있는 사람은 다시 볼
 *   길이 없다. `/me`의 「약관」 카드와 랜딩 푸터 둘 다에서 연다.
 *
 * ⚠️ **이건 초안이다.** 관할 법률과 사업자 정보는 여기서 알 수 없다.
 * 사업자로 운영한다면 상호·주소·개인정보 보호책임자를 §연락처에 추가할 것.
 */

/**
 * 문의처.
 *
 * **기본값을 코드에 둔다.** 환경 변수로만 두면 Vercel에 값을 안 넣은 채 배포됐을 때
 * 개인정보 처리방침에 "(문의처 미설정)"이 그대로 뜬다 — 하필 App Store 심사자가 계정도
 * 없이 열어 보는 페이지다. 운영자가 바꾸고 싶으면 환경 변수로 덮는다.
 */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'neogul02@icloud.com';

/** 본문을 마지막으로 고친 날. 문서를 고치면 **반드시 같이 올린다** */
export const LEGAL_UPDATED = '2026-12-09';

export type LegalSection = { heading: string; body: string[] };
export type LegalDoc = Record<Locale, LegalSection[]>;

const contact = () => CONTACT_EMAIL;

export const TERMS: LegalDoc = {
  ko: [
    {
      heading: '1. 이 약관은 무엇인가요',
      body: [
        'todolight(이하 "서비스")는 팀이 서로의 할 일을 한 화면에서 보고 대신 처리할 수 있게 하는 공유 투두 보드입니다. 이 약관은 서비스를 쓰는 사람과 운영자 사이의 약속을 적은 것이고, 회원가입을 하면 이 약관에 동의한 것으로 봅니다.',
      ],
    },
    {
      heading: '2. 계정',
      body: [
        '계정은 이메일과 비밀번호로 만듭니다. 계정 정보를 안전하게 관리할 책임은 본인에게 있고, 다른 사람과 계정을 함께 쓰지 말아 주세요.',
        '만 14세 미만은 서비스를 이용할 수 없습니다.',
        '계정은 언제든지 앱 안의 설정 → 계정 삭제에서 직접 지울 수 있습니다. 삭제하면 로그인 정보와 이름·이메일·프로필 사진이 지워지고 되돌릴 수 없습니다.',
      ],
    },
    {
      heading: '3. 조직과 공유',
      body: [
        '서비스의 핵심은 공유입니다. 같은 조직의 멤버는 서로의 할 일 목록, 메모, 일정, 가계부 기록을 볼 수 있고 서로의 할 일을 대신 처리할 수 있습니다. 조직에 참여하는 것은 그 사람들에게 내가 적은 내용을 보여 주기로 하는 것입니다.',
        '보여 주고 싶지 않은 내용은 적지 말아 주세요. 특히 비밀번호, 카드 번호, 주민등록번호 같은 것은 어떤 칸에도 넣지 마세요.',
        '조직의 방장과 관리자는 멤버를 초대하고 내보낼 수 있으며, 조직 이름과 아이콘을 바꿀 수 있습니다.',
      ],
    },
    {
      heading: '4. 하면 안 되는 것',
      body: [
        '법을 어기는 데 쓰거나, 남의 계정에 무단으로 접근하거나, 서비스를 방해할 목적으로 비정상적인 요청을 보내는 행위를 금지합니다.',
        '다른 사람의 권리를 침해하는 내용(저작권 침해물, 명예훼손, 괴롭힘)을 올리지 말아 주세요.',
        '이런 행위가 확인되면 사전 통지 없이 계정 이용을 제한할 수 있습니다.',
      ],
    },
    {
      heading: '5. 내가 적은 내용',
      body: [
        '할 일, 메모, 일정, 가계부 기록의 권리는 적은 사람에게 있습니다. 운영자는 서비스를 제공하고 백업하는 데 필요한 범위에서만 이 내용을 저장·처리합니다.',
        '다만 같은 조직 멤버에게는 서비스의 성격상 공개되며, 내가 조직을 나가거나 계정을 삭제해도 팀에 남긴 기록은 이름 없이 조직에 남습니다. 팀의 장부와 기록이 한 사람이 나갔다고 바뀌면 안 되기 때문입니다.',
      ],
    },
    {
      heading: '6. 서비스의 변경과 중단',
      body: [
        '서비스는 개인이 만들어 운영하는 프로젝트입니다. 기능이 바뀌거나 서비스가 중단될 수 있고, 중요한 변경은 미리 알리도록 노력하겠습니다.',
        '서비스는 "있는 그대로" 제공됩니다. 무료로 제공되는 범위에서는 데이터 손실·중단으로 인한 손해에 대해 법이 허용하는 최대한도로 책임을 지지 않습니다. 중요한 자료는 따로 보관해 주세요.',
      ],
    },
    {
      heading: '7. todolight Pro(유료 구독)',
      body: [
        '조직은 멤버와 대기 중인 초대를 합쳐 5명까지 무료로 쓸 수 있습니다. 방장이 todolight Pro를 구독하면 그 사람이 방장인 조직에는 인원 제한이 없습니다.',
        'iOS 앱에서는 App Store 인앱 결제로 1개월·3개월·6개월·1년 단위로 구독합니다. 결제는 Apple 계정으로 청구되며, 기간이 끝나기 24시간 전까지 해지하지 않으면 같은 기간으로 자동 갱신됩니다. 해지와 환불은 App Store 계정 설정과 Apple의 정책을 따릅니다.',
        '구독이 끝나도 이미 들어와 있는 멤버와 기록은 그대로 남습니다. 새로 초대하는 것만 다시 제한됩니다.',
      ],
    },
    {
      heading: '8. 약관의 변경',
      body: [
        '약관이 바뀌면 이 페이지의 본문과 최종 수정일을 갱신합니다. 변경 이후에도 서비스를 계속 이용하면 바뀐 약관에 동의한 것으로 봅니다.',
      ],
    },
    {
      heading: '9. 연락처',
      body: [`문의: ${contact()}`],
    },
  ],
  en: [
    {
      heading: '1. About these terms',
      body: [
        'todolight ("the Service") is a shared to-do board that lets a team see each other’s tasks on one screen and take care of them for one another. These terms describe the agreement between you and the operator of the Service. By creating an account you agree to them.',
      ],
    },
    {
      heading: '2. Your account',
      body: [
        'Accounts are created with an email address and a password. You are responsible for keeping your credentials safe; please do not share an account with other people.',
        'The Service is not available to anyone under 14 years of age.',
        'You can delete your account at any time from Settings → Delete account inside the app. Deleting removes your sign-in details, name, email, and profile photo, and cannot be undone.',
      ],
    },
    {
      heading: '3. Organizations and sharing',
      body: [
        'Sharing is the point of the Service. Members of the same organization can see each other’s to-dos, notes, events, and ledger entries, and can complete each other’s tasks. Joining an organization means agreeing to show those people what you write.',
        'Do not write anything you would not want them to see. In particular, never enter passwords, card numbers, or government identification numbers into any field.',
        'An organization’s owner and admins can invite and remove members and can change the organization’s name and icon.',
      ],
    },
    {
      heading: '4. What you may not do',
      body: [
        'Do not use the Service to break the law, access other people’s accounts without permission, or send abnormal traffic intended to disrupt it.',
        'Do not post content that infringes other people’s rights, including copyright infringement, defamation, or harassment.',
        'Accounts found doing these things may be restricted without prior notice.',
      ],
    },
    {
      heading: '5. Your content',
      body: [
        'You keep the rights to the to-dos, notes, events, and ledger entries you write. The operator stores and processes them only as far as is needed to run and back up the Service.',
        'They are, by design, visible to the other members of your organization. If you leave an organization or delete your account, what you left with the team stays in the organization without your name attached — a team’s records should not change because one person left.',
      ],
    },
    {
      heading: '6. Changes and interruptions',
      body: [
        'The Service is an individually operated project. Features may change and the Service may be discontinued; we will make an effort to announce significant changes in advance.',
        'The Service is provided "as is". To the maximum extent permitted by law, and for the parts provided free of charge, the operator is not liable for damages arising from data loss or interruption. Please keep your own copy of anything important.',
      ],
    },
    {
      heading: '7. todolight Pro (paid subscription)',
      body: [
        'An organization can have up to 5 people, counting members and pending invitations, for free. If the owner subscribes to todolight Pro, organizations they own have no member limit.',
        "In the iOS app, you subscribe through App Store in-app purchase for 1 month, 3 months, 6 months, or 1 year. Payment is charged to your Apple account, and the subscription renews automatically for the same period unless cancelled at least 24 hours before it ends. Cancellation and refunds follow your App Store account settings and Apple's policies.",
        'When a subscription ends, existing members and records stay as they are; only new invitations are limited again.',
      ],
    },
    {
      heading: '8. Changes to these terms',
      body: [
        'If these terms change, this page and its last-updated date are updated. Continuing to use the Service after a change means you accept the updated terms.',
      ],
    },
    {
      heading: '9. Contact',
      body: [`Contact: ${contact()}`],
    },
  ],
  ja: [
    {
      heading: '1. この規約について',
      body: [
        'todolight（以下「本サービス」）は、チームがお互いのタスクを一つの画面で見て、代わりに対応できる共有ToDoボードです。この規約は、本サービスを使う人と運営者との約束を定めたもので、新規登録をするとこの規約に同意したものとみなします。',
      ],
    },
    {
      heading: '2. アカウント',
      body: [
        'アカウントはメールアドレスとパスワードで作成します。アカウント情報を安全に管理する責任はご本人にあり、他の人とアカウントを共有しないでください。',
        '14歳未満の方は本サービスを利用できません。',
        'アカウントは、いつでもアプリ内の「設定 → アカウント削除」から削除できます。削除すると、ログイン情報と名前・メールアドレス・プロフィール写真が消え、元に戻せません。',
      ],
    },
    {
      heading: '3. チームと共有',
      body: [
        '本サービスの中心は共有です。同じチームのメンバーは、お互いのタスク、メモ、予定、支出の記録を見ることができ、お互いのタスクを代わりに対応できます。チームに参加することは、そのメンバーに自分が書いた内容を見せることに同意することです。',
        '見せたくない内容は書かないでください。特にパスワード、カード番号、マイナンバーなどは、どの欄にも入力しないでください。',
        'チームのオーナーと管理者は、メンバーを招待したり外したりでき、チーム名とアイコンを変更できます。',
      ],
    },
    {
      heading: '4. 禁止事項',
      body: [
        '法律に違反する目的での利用、他人のアカウントへの無断アクセス、本サービスを妨害する目的での不正なリクエストの送信を禁止します。',
        '他人の権利を侵害する内容（著作権侵害、名誉毀損、嫌がらせ）を投稿しないでください。',
        'こうした行為が確認された場合、事前の通知なくアカウントの利用を制限することがあります。',
      ],
    },
    {
      heading: '5. 自分が書いた内容',
      body: [
        'タスク、メモ、予定、支出の記録の権利は、書いた人にあります。運営者は、本サービスの提供とバックアップに必要な範囲でのみ、これらの内容を保存・処理します。',
        'ただし、本サービスの性質上、同じチームのメンバーには公開されます。チームを抜けたりアカウントを削除したりしても、チームに残した記録は名前なしでチームに残ります。一人が抜けたことでチームの帳簿や記録が変わってはいけないからです。',
      ],
    },
    {
      heading: '6. サービスの変更と中断',
      body: [
        '本サービスは個人が作って運営しているプロジェクトです。機能が変わったり、サービスが中断したりすることがあります。重要な変更はできるだけ事前にお知らせします。',
        '本サービスは「現状のまま」提供されます。無料で提供される範囲では、データの損失や中断による損害について、法律で認められる最大限の範囲で責任を負いません。大切な資料は別に保管してください。',
      ],
    },
    {
      heading: '7. todolight Pro（有料サブスクリプション）',
      body: [
        'チームは、メンバーと保留中の招待を合わせて5人まで無料で使えます。オーナーがtodolight Proに登録すると、その人がオーナーのチームには人数の制限がなくなります。',
        'iOSアプリでは、App Storeのアプリ内課金で1か月・3か月・6か月・1年単位で登録します。料金はApple IDに請求され、期間終了の24時間前までに解約しない限り、同じ期間で自動更新されます。解約と返金は、App Storeのアカウント設定とAppleのポリシーに従います。',
        'サブスクリプションが終了しても、すでに参加しているメンバーと記録はそのまま残ります。新しい招待だけが再び制限されます。',
      ],
    },
    {
      heading: '8. 規約の変更',
      body: [
        '規約が変わった場合は、このページの本文と最終更新日を更新します。変更後も本サービスを使い続けた場合は、変更後の規約に同意したものとみなします。',
      ],
    },
    {
      heading: '9. お問い合わせ',
      body: [`お問い合わせ：${contact()}`],
    },
  ],
  zh: [
    {
      heading: '1. 本条款是什么',
      body: [
        'todolight（以下简称"服务"）是一个共享待办看板，让团队在同一个页面查看彼此的待办并能代为处理。本条款记录了使用服务的人与运营者之间的约定，注册即视为同意本条款。',
      ],
    },
    {
      heading: '2. 账号',
      body: [
        '账号通过邮箱和密码创建。妥善保管账号信息是你本人的责任，请不要与他人共用账号。',
        '未满 14 周岁的人不能使用本服务。',
        '你可以随时在应用内的「设置 → 删除账号」中自行删除账号。删除后，登录信息以及名字、邮箱、头像将被删除，且无法恢复。',
      ],
    },
    {
      heading: '3. 团队与共享',
      body: [
        '服务的核心是共享。同一团队的成员可以查看彼此的待办列表、备注、日程和支出记录，并可以代为处理彼此的待办。加入团队即表示你同意让这些人看到你填写的内容。',
        '不想被看到的内容请不要填写。尤其是密码、银行卡号、身份证号等，请不要填入任何输入框。',
        '团队的所有者和管理员可以邀请和移出成员，也可以修改团队名称和图标。',
      ],
    },
    {
      heading: '4. 禁止事项',
      body: [
        '禁止将服务用于违法用途、未经授权访问他人账号，或以干扰服务为目的发送异常请求。',
        '请不要上传侵犯他人权利的内容（侵犯著作权的内容、诽谤、骚扰）。',
        '一经确认存在上述行为，我们可能在不事先通知的情况下限制账号的使用。',
      ],
    },
    {
      heading: '5. 你填写的内容',
      body: [
        '待办、备注、日程、支出记录的权利归填写者所有。运营者仅在提供服务和备份所需的范围内存储和处理这些内容。',
        '不过，基于服务的性质，这些内容会对同一团队的成员公开；即使你退出团队或删除账号，你在团队中留下的记录也会以匿名方式保留在团队中。因为团队的账本和记录不应因为一个人离开而改变。',
      ],
    },
    {
      heading: '6. 服务的变更与中止',
      body: [
        '本服务是由个人开发和运营的项目。功能可能会变更，服务也可能中止；重要的变更我们会尽量提前告知。',
        '服务按"现状"提供。在免费提供的范围内，对于数据丢失或服务中断造成的损失，我们在法律允许的最大限度内不承担责任。重要资料请另行保存。',
      ],
    },
    {
      heading: '7. todolight Pro（付费订阅）',
      body: [
        '每个团队的成员与待处理邀请合计最多 5 人可免费使用。所有者订阅 todolight Pro 后，其担任所有者的团队不再限制人数。',
        '在 iOS 应用中，可通过 App Store 应用内购买，以 1 个月·3 个月·6 个月·1 年为单位订阅。费用向 Apple 账户收取，除非在期满前至少 24 小时取消，否则将按相同期限自动续订。取消和退款遵循 App Store 账户设置及 Apple 的政策。',
        '订阅结束后，已加入的成员和记录会保留，只是重新限制新的邀请。',
      ],
    },
    {
      heading: '8. 条款的变更',
      body: [
        '条款变更时，我们会更新本页面的正文和最后更新日期。变更后继续使用服务，即视为同意变更后的条款。',
      ],
    },
    {
      heading: '9. 联系方式',
      body: [`联系邮箱：${contact()}`],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  ko: [
    {
      heading: '1. 어떤 정보를 모으나요',
      body: [
        '계정 정보 — 이메일 주소, 비밀번호(암호화되어 저장되며 운영자도 원문을 볼 수 없습니다), 가입 시각.',
        '프로필 — 팀원에게 보일 이름, 프로필 사진(올린 경우), 테마·언어·화면 표시 설정.',
        '서비스 이용 내용 — 할 일과 그 상태·마감일, 메모, 일정, 가계부 기록(금액·항목·쓴 날), 조직과 멤버 관계, 초대 이메일 주소.',
        '알림 — iOS 앱에서 알림을 허용하면 그 기기로 알림을 보내기 위한 기기 토큰과, 내 설정의 알림 켜고 끄기 값.',
        '구독 정보 — todolight Pro를 구독하면 상품·만료일·App Store 거래 번호. 카드 번호 등 결제 수단 정보는 Apple이 처리하며 저희는 받지 않습니다.',
        '별도의 광고 식별자나 위치 정보, 연락처 목록은 수집하지 않습니다. 광고를 붙이지 않고, 제3자 분석 도구도 쓰지 않습니다.',
      ],
    },
    {
      heading: '2. 무엇에 쓰나요',
      body: [
        '로그인과 본인 확인, 조직 안에서 누구의 할 일인지 구분하기, 팀원에게 초대장을 띄우기, 앱 알림 보내기, 구독 확인하기, 서비스 오류를 확인하고 고치기 — 이것이 전부입니다.',
        '모은 정보를 광고에 쓰거나 제3자에게 판매하지 않습니다.',
      ],
    },
    {
      heading: '3. 누구에게 보이나요',
      body: [
        '같은 조직의 멤버 — 이름, 프로필 사진, 그리고 그 조직에 적은 할 일·메모·일정·가계부 기록이 보입니다. 서비스의 목적 자체가 이 공유입니다.',
        '조직에 초대할 때는 초대받는 사람의 이메일 주소가 그 조직의 방장·관리자에게 보입니다.',
      ],
    },
    {
      heading: '4. 어디에 보관하나요',
      body: [
        '데이터베이스·인증·파일 저장은 Supabase(서울 리전, ap-northeast-2)를 씁니다. 애플리케이션 호스팅은 Vercel을 씁니다. 앱 알림은 Apple 푸시 알림 서비스(APNs)를 거쳐 전달되고, 구독 결제는 Apple이 처리합니다. 모두 서비스 제공에 필요한 범위에서 데이터를 처리하는 수탁자입니다.',
        '프로필 사진과 조직 아이콘은 공개 URL로 저장됩니다 — 주소를 아는 사람은 볼 수 있으니, 남에게 보여도 괜찮은 사진만 올려 주세요.',
      ],
    },
    {
      heading: '5. 얼마나 보관하나요',
      body: [
        '계정이 살아 있는 동안 보관합니다. 알림용 기기 토큰은 로그아웃하거나 알림을 받을 수 없게 된 기기에서 지웁니다.',
        '할 일·일정·가계부의 "지우기"는 되돌릴 수 있도록 표시만 하는 방식(소프트 삭제)이라, 지운 뒤에도 행 자체는 데이터베이스에 남습니다. 화면에는 더 이상 보이지 않습니다.',
        '계정을 삭제하면 로그인 정보(이메일·비밀번호)와 이름·프로필 사진이 지워지고 다시 로그인할 수 없습니다. 팀에 남긴 할 일·메모·가계부 기록은 이름 없이 조직에 남습니다 — 팀의 기록이 한 사람이 나갔다고 바뀌면 안 되기 때문입니다. 이 기록까지 지워야 한다면 아래 연락처로 알려 주세요.',
      ],
    },
    {
      heading: '6. 내 권리',
      body: [
        '언제든지 앱 안에서 프로필을 고치고, 조직에서 나가고, 설정 → 계정 삭제로 계정을 지울 수 있습니다.',
        '내 정보의 열람·정정·삭제·처리 정지를 요구할 수 있고, 요청은 아래 연락처로 받습니다.',
      ],
    },
    {
      heading: '7. 어린이',
      body: ['만 14세 미만의 개인정보를 의도적으로 수집하지 않습니다.'],
    },
    {
      heading: '8. 방침의 변경',
      body: [
        '이 방침이 바뀌면 이 페이지의 본문과 최종 수정일을 갱신합니다. 중요한 변경은 앱 안에서 따로 알리겠습니다.',
      ],
    },
    {
      heading: '9. 연락처',
      body: [`개인정보 관련 문의: ${contact()}`],
    },
  ],
  en: [
    {
      heading: '1. What we collect',
      body: [
        'Account details — your email address, your password (stored hashed; the operator cannot read it), and when you signed up.',
        'Profile — the name your teammates see, a profile photo if you upload one, and your theme, language, and display preferences.',
        'Your use of the Service — to-dos with their status and due dates, notes, events, ledger entries (amount, title, date spent), organization membership, and the email addresses used for invitations.',
        'Notifications — if you allow notifications in the iOS app, a device token used to deliver them to that device, plus your notification preferences.',
        'Subscription — if you subscribe to todolight Pro, the plan, expiry date, and App Store transaction ID. Payment details such as card numbers are handled by Apple and never reach us.',
        'We do not collect advertising identifiers, location, or your contacts. There are no ads and no third-party analytics.',
      ],
    },
    {
      heading: '2. What we use it for',
      body: [
        'Signing you in, telling whose to-do is whose inside an organization, showing invitations to the people they were sent to, sending app notifications, checking your subscription, and diagnosing and fixing errors. That is all.',
        'We do not use this information for advertising and we do not sell it to third parties.',
      ],
    },
    {
      heading: '3. Who can see it',
      body: [
        'Members of your organization see your name, your profile photo, and the to-dos, notes, events, and ledger entries you wrote in that organization. This sharing is the purpose of the Service.',
        'When you invite someone, their email address is visible to that organization’s owner and admins.',
      ],
    },
    {
      heading: '4. Where it is stored',
      body: [
        'The database, authentication, and file storage run on Supabase (Seoul region, ap-northeast-2). The application is hosted on Vercel. App notifications are delivered through the Apple Push Notification service (APNs), and subscription payments are handled by Apple. All of them process data on our behalf only as needed to run the Service.',
        'Profile photos and organization icons are stored at public URLs — anyone with the address can view them, so please only upload images you are comfortable sharing.',
      ],
    },
    {
      heading: '5. How long it is kept',
      body: [
        'For as long as your account exists. Device tokens for notifications are deleted when you sign out or when the device can no longer receive them.',
        'Deleting a to-do, event, or ledger entry marks it deleted so it can be undone (a soft delete); the row remains in the database but is no longer shown anywhere in the app.',
        'Deleting your account removes your sign-in details, name, and profile photo, and you can no longer sign in. Todos, notes, and ledger entries you left with a team remain in that organization without your name attached — a team’s records should not change because one person left. If you need those removed as well, contact us at the address below.',
      ],
    },
    {
      heading: '6. Your rights',
      body: [
        'You can edit your profile, leave an organization, and delete your account from Settings → Delete account at any time.',
        'You may request access to, correction of, deletion of, or a halt to the processing of your personal data, using the contact address below.',
      ],
    },
    {
      heading: '7. Children',
      body: ['We do not knowingly collect personal information from anyone under 14 years of age.'],
    },
    {
      heading: '8. Changes to this policy',
      body: [
        'If this policy changes, this page and its last-updated date are updated. Significant changes will also be announced inside the app.',
      ],
    },
    {
      heading: '9. Contact',
      body: [`Privacy enquiries: ${contact()}`],
    },
  ],
  ja: [
    {
      heading: '1. 集める情報',
      body: [
        'アカウント情報 — メールアドレス、パスワード（暗号化して保存され、運営者も元の文字列を見ることはできません）、登録日時。',
        'プロフィール — メンバーに表示される名前、プロフィール写真（アップロードした場合）、テーマ・言語・表示の設定。',
        'サービスの利用内容 — タスクとその状態・期限、メモ、予定、支出の記録（金額・項目・使った日）、チームとメンバーの関係、招待したメールアドレス。',
        '通知 — iOSアプリで通知を許可した場合、その端末に通知を送るための端末トークンと、設定の通知のオン・オフ。',
        'サブスクリプション情報 — todolight Proに登録した場合、プラン・有効期限・App Storeの取引番号。カード番号などの支払い情報はAppleが処理し、私たちが受け取ることはありません。',
        '広告識別子や位置情報、連絡先は集めません。広告は表示せず、第三者の分析ツールも使いません。',
      ],
    },
    {
      heading: '2. 何に使うか',
      body: [
        'ログインと本人確認、チーム内で誰のタスクかを見分けること、メンバーに招待を表示すること、アプリの通知を送ること、サブスクリプションを確認すること、サービスのエラーを確認して直すこと — これがすべてです。',
        '集めた情報を広告に使ったり、第三者に販売したりしません。',
      ],
    },
    {
      heading: '3. 誰に見えるか',
      body: [
        '同じチームのメンバー — 名前、プロフィール写真、そしてそのチームに書いたタスク・メモ・予定・支出の記録が見えます。この共有こそが本サービスの目的です。',
        'チームに招待するときは、招待される人のメールアドレスがそのチームのオーナー・管理者に見えます。',
      ],
    },
    {
      heading: '4. どこに保管するか',
      body: [
        'データベース・認証・ファイルの保存にはSupabase（ソウルリージョン、ap-northeast-2）を使います。アプリのホスティングにはVercelを使います。アプリの通知はAppleプッシュ通知サービス（APNs）を通じて届けられ、サブスクリプションの決済はAppleが処理します。いずれも本サービスの提供に必要な範囲でデータを処理する委託先です。',
        'プロフィール写真とチームのアイコンは公開URLで保存されます。アドレスを知っている人は見ることができるので、他の人に見られても構わない写真だけをアップロードしてください。',
      ],
    },
    {
      heading: '5. 保管する期間',
      body: [
        'アカウントが存在する間、保管します。通知用の端末トークンは、ログアウトしたときや通知を受け取れなくなった端末から削除します。',
        'タスク・予定・支出の「削除」は、元に戻せるように印を付けるだけの方式（ソフトデリート）のため、削除した後も行そのものはデータベースに残ります。画面には表示されなくなります。',
        'アカウントを削除すると、ログイン情報（メールアドレス・パスワード）と名前・プロフィール写真が消え、再びログインできなくなります。チームに残したタスク・メモ・支出の記録は名前なしでチームに残ります。一人が抜けたことでチームの記録が変わってはいけないからです。これらの記録も削除が必要な場合は、下記の連絡先までお知らせください。',
      ],
    },
    {
      heading: '6. あなたの権利',
      body: [
        'いつでもアプリ内でプロフィールを編集し、チームを抜け、「設定 → アカウント削除」でアカウントを削除できます。',
        'ご自身の情報の開示・訂正・削除・利用停止を求めることができます。ご依頼は下記の連絡先で受け付けます。',
      ],
    },
    {
      heading: '7. 子どもについて',
      body: ['14歳未満の方の個人情報を意図的に集めることはありません。'],
    },
    {
      heading: '8. このポリシーの変更',
      body: [
        'このポリシーが変わった場合は、このページの本文と最終更新日を更新します。重要な変更はアプリ内でもお知らせします。',
      ],
    },
    {
      heading: '9. お問い合わせ',
      body: [`個人情報に関するお問い合わせ：${contact()}`],
    },
  ],
  zh: [
    {
      heading: '1. 我们收集哪些信息',
      body: [
        '账号信息 — 邮箱地址、密码（加密存储，运营者也无法看到原文）、注册时间。',
        '个人资料 — 向成员显示的名字、头像（如有上传）、主题·语言·显示设置。',
        '服务使用内容 — 待办及其状态·截止日期、备注、日程、支出记录（金额·项目·日期）、团队与成员关系、邀请的邮箱地址。',
        '通知 — 如果你在 iOS 应用中允许通知，我们会保存用于向该设备发送通知的设备令牌，以及「我的设置」中通知的开关状态。',
        '订阅信息 — 订阅 todolight Pro 时的商品·到期日·App Store 交易编号。银行卡号等支付信息由 Apple 处理，我们不会获取。',
        '我们不收集广告标识符、位置信息或通讯录。不投放广告，也不使用第三方分析工具。',
      ],
    },
    {
      heading: '2. 用于什么',
      body: [
        '登录与身份确认、在团队中区分是谁的待办、向成员显示邀请、发送应用通知、确认订阅、发现并修复服务错误 — 仅此而已。',
        '我们不会将收集的信息用于广告，也不会出售给第三方。',
      ],
    },
    {
      heading: '3. 谁能看到',
      body: [
        '同一团队的成员 — 可以看到你的名字、头像，以及你在该团队中填写的待办·备注·日程·支出记录。这种共享正是服务的目的。',
        '邀请他人加入团队时，被邀请人的邮箱地址会对该团队的所有者·管理员可见。',
      ],
    },
    {
      heading: '4. 存储在哪里',
      body: [
        '数据库·认证·文件存储使用 Supabase（首尔区域，ap-northeast-2）。应用托管使用 Vercel。应用通知通过 Apple 推送通知服务（APNs）送达，订阅付款由 Apple 处理。它们都是在提供服务所需范围内处理数据的受托方。',
        '头像和团队图标以公开 URL 存储 — 知道地址的人都能看到，请只上传给别人看也没关系的照片。',
      ],
    },
    {
      heading: '5. 保存多久',
      body: [
        '在账号存续期间保存。用于通知的设备令牌会在退出登录或设备无法再接收通知时删除。',
        '待办·日程·支出的"删除"采用仅做标记、可以恢复的方式（软删除），删除后该行本身仍保留在数据库中，只是不再显示在画面上。',
        '删除账号后，登录信息（邮箱·密码）以及名字·头像会被删除，且无法再次登录。你在团队中留下的待办·备注·支出记录会以匿名方式保留在团队中 — 因为团队的记录不应因为一个人离开而改变。如果需要连这些记录也删除，请通过下方联系方式告知我们。',
      ],
    },
    {
      heading: '6. 你的权利',
      body: [
        '你可以随时在应用内修改个人资料、退出团队，并通过「设置 → 删除账号」删除账号。',
        '你可以要求查阅、更正、删除或停止处理你的信息，请通过下方联系方式提出。',
      ],
    },
    {
      heading: '7. 儿童',
      body: ['我们不会有意收集未满 14 周岁者的个人信息。'],
    },
    {
      heading: '8. 政策的变更',
      body: [
        '本政策变更时，我们会更新本页面的正文和最后更新日期。重要的变更会在应用内另行告知。',
      ],
    },
    {
      heading: '9. 联系方式',
      body: [`隐私相关咨询：${contact()}`],
    },
  ],
};

/**
 * 지원 페이지(`/support`) — App Store Connect의 **지원 URL**이 가리키는 곳.
 * 지원 URL은 연락처가 보이는 웹 페이지여야 한다(mailto는 안 받는다). 약관과 같은 틀로 그린다.
 */
export const SUPPORT: LegalDoc = {
  ko: [
    {
      heading: '문의하기',
      body: [
        `궁금한 점이나 고장 신고, 의견은 ${contact()}로 메일을 보내 주세요. 보통 2~3일 안에 답장해요.`,
        '앱 안에서는 설정 → 문의 → 의견 보내기를 누르면 계정 ID가 적힌 메일이 바로 열려요.',
      ],
    },
    {
      heading: '초대를 보냈는데 상대가 못 받았어요',
      body: [
        '초대는 메일로 가지 않아요. 초대받은 사람이 초대한 그 이메일로 가입해서 앱을 열면, 오른쪽 아래 프로필 메뉴에서 초대장을 볼 수 있어요. 팀 화면의 대기 목록에서 「알려 주기」를 눌러 카카오톡이나 문자로 알려 주세요.',
        '팀 화면의 「초대 링크 만들기」로 링크를 보내면 이메일이 달라도 바로 들어올 수 있어요. 링크는 7일 동안 쓸 수 있어요.',
      ],
    },
    {
      heading: '계정을 지우고 싶어요',
      body: ['설정 맨 아래 「계정 삭제」에서 바로 지울 수 있어요. 이름·이메일·사진과 로그인 정보가 지워지고 되돌릴 수 없어요.'],
    },
    {
      heading: '구독을 해지하고 싶어요',
      body: [
        'todolight Pro는 App Store 구독이에요. iPhone의 설정 → 내 이름 → 구독 → todolight에서 해지할 수 있어요. 해지해도 지금 기간이 끝날 때까지는 Pro로 쓸 수 있어요.',
      ],
    },
  ],
  en: [
    {
      heading: 'Contact us',
      body: [
        `For questions, bug reports, or feedback, email ${contact()}. We usually reply within 2–3 days.`,
        'In the app, go to Settings → Contact → Send feedback to open an email with your account ID already filled in.',
      ],
    },
    {
      heading: 'I sent an invite but they never got it',
      body: [
        'Invites are not sent by email. Once the invited person signs up with the email you invited and opens the app, they will find the invite in the profile menu at the bottom right. Use "Send it yourself" in the pending list on the Team screen to tell them by message.',
        'Or tap "Create invite link" on the Team screen and send the link. Whoever opens it can join right away with any email. Links work for 7 days.',
      ],
    },
    {
      heading: 'I want to delete my account',
      body: ['Go to Delete account at the bottom of Settings. Your name, email, photo, and sign-in details are removed, and this cannot be undone.'],
    },
    {
      heading: 'I want to cancel my subscription',
      body: [
        'todolight Pro is an App Store subscription. Cancel it in iPhone Settings → your name → Subscriptions → todolight. You keep Pro until the end of the current period.',
      ],
    },
  ],
  ja: [
    {
      heading: 'お問い合わせ',
      body: [
        `ご質問・不具合の報告・ご意見は ${contact()} までメールでお送りください。通常2〜3日以内にお返事します。`,
        'アプリでは、設定 → お問い合わせ → ご意見を送る を押すと、アカウントIDが入ったメールがすぐに開きます。',
      ],
    },
    {
      heading: '招待したのに相手に届きません',
      body: [
        '招待はメールでは送られません。招待されたメールアドレスで登録してアプリを開くと、右下のプロフィールメニューに招待が表示されます。チーム画面の保留中リストで「知らせる」を押して、メッセージで伝えてください。',
        'チーム画面の「招待リンクを作る」でリンクを送ると、メールアドレスが違ってもすぐに参加できます。リンクは7日間使えます。',
      ],
    },
    {
      heading: 'アカウントを削除したい',
      body: ['設定の一番下にある「アカウント削除」からすぐに削除できます。名前・メールアドレス・写真とログイン情報が削除され、元に戻せません。'],
    },
    {
      heading: 'サブスクリプションを解約したい',
      body: [
        'todolight Pro は App Store のサブスクリプションです。iPhone の設定 → ユーザー名 → サブスクリプション → todolight から解約できます。解約しても現在の期間が終わるまでは Pro を使えます。',
      ],
    },
  ],
  zh: [
    {
      heading: '联系我们',
      body: [
        `如有疑问、问题反馈或建议，请发送邮件至 ${contact()}。我们通常会在 2–3 天内回复。`,
        '在应用中，点按 设置 → 联系我们 → 发送意见，会直接打开一封已填好账号 ID 的邮件。',
      ],
    },
    {
      heading: '我发送了邀请，但对方没有收到',
      body: [
        '邀请不会通过邮件发送。被邀请的人用被邀请的邮箱注册并打开应用后，就能在右下角的个人菜单中看到邀请。可以在团队页面的待处理列表中点按「告诉对方」，通过消息通知对方。',
        '也可以在团队页面点按「创建邀请链接」发送链接，对方用任何邮箱都能直接加入。链接 7 天内有效。',
      ],
    },
    {
      heading: '我想删除账号',
      body: ['在设置最下方的「删除账号」中即可删除。姓名、邮箱、照片和登录信息都会被删除，且无法恢复。'],
    },
    {
      heading: '我想取消订阅',
      body: [
        'todolight Pro 是 App Store 订阅。请在 iPhone 设置 → 你的姓名 → 订阅 → todolight 中取消。取消后，在当前周期结束前仍可使用 Pro。',
      ],
    },
  ],
};
