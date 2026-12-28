import PhotosUI
import Supabase
import SwiftUI
import UIKit
import TodoLightKit

/// 내 설정 — 웹 `app/(app)/me/MeClient.tsx`.
///
/// **저장 버튼이 없다.** 테마는 고르는 순간 화면이 바뀌고 사진은 고르는 즉시 올라가는데 저장 버튼만
/// 남겨 두면 "어떤 건 눌러야 남는지"를 화면이 설명하지 못한다. 이름만 입력이 멎은 뒤(700ms) 보낸다.
/// 실패하면 토스트로 알리고 값을 되돌린다.
struct MeView: View {
    @Environment(\.tokens) private var tk
    @Environment(ThemeStore.self) private var theme
    @Environment(LangStore.self) private var lang
    @Environment(SessionStore.self) private var session
    @Environment(\.openURL) private var openURL
    let userId: String
    private var email: String? { profile?.email }

    @State private var profile: Profile?
    @State private var name = ""
    @State private var savedName = ""
    @State private var showDone = true
    @State private var notifyMy = true
    @State private var notifyOrg = true
    @State private var notifyTeam = false
    @State private var liveOn = MyTodosActivity.isRunning
    @State private var photoURL: String?
    @State private var photoItem: PhotosPickerItem?
    /// 동그라미에 맞추는 중인 사진
    @State private var picked: PickedPhoto?
    @State private var uploading = false
    @State private var toast: String?
    @State private var deleteOpen = false
    @State private var proOpen = false
    @State private var manageOpen = false
    @State private var handleOpen = false

    private var api: APIClient { Backend.shared.api }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // 프로필이 오기 전에는 빈 이름 칸 대신 자리 표시 — 비어 보이면 이름이 지워진 줄 안다
                profileCard
                    .redacted(reason: profile == nil ? .placeholder : [])
                    .modifier(PulseWhile(active: profile == nil))
                    .allowsHitTesting(profile != nil)
                themeCard
                langCard
                viewCard
                notifyCard
                if AppConfig.purchasesEnabled { proCard }
                legalCard
                contactCard
                deleteCard
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 20)
        }
        .background(CanvasBackground())
        .overlay(alignment: .bottom) { Toast(message: $toast) }
        .task { await load() }
        // 8시간이 지나 iOS가 내렸거나 잠금화면에서 밀어 치웠을 수 있다 — 들어올 때마다 실제 상태로
        .onAppear { liveOn = MyTodosActivity.isRunning }
        .task(id: name) { await saveNameAfterPause() }
        .onChange(of: photoItem) { _, item in if let item { Task { await adjust(item) } } }
        .fullScreenCover(item: $picked) { p in
            PhotoCropper(image: p.image) { square in Task { await upload(p.image, square: square) } }
        }
        .sheet(isPresented: $proOpen) { ProSheet(userId: userId) }
        .manageSubscriptionsSheet(isPresented: $manageOpen)
        .task { if AppConfig.purchasesEnabled { await ProStore.shared.refresh() } }
        .sheet(isPresented: $handleOpen) {
            HandleSheet(current: profile?.handle) { p in
                profile = p
                toast = tr("아이디를 바꿨어요.", "ID updated.", "IDを変更しました。", "ID 已更新。")
            }
        }
        .sheet(isPresented: $deleteOpen) {
            DeleteAccountSheet { await session.signOut() }
        }
    }

    // MARK: 카드들

    private var profileCard: some View {
        PageCard {
            // 이름은 아래 칸이 이미 보여 준다 — 아바타 옆에 또 적지 않는다
            // 사진을 누르면 고르기·지우기가 뜬다(EditablePhoto) — 버튼 두 개를 늘어놓지 않는다
            HStack(spacing: 14) {
                EditablePhoto(hasPhoto: photoURL != nil, uploading: uploading,
                              viewUrl: photoURL.flatMap(URL.init(string:)), viewName: name, item: $photoItem,
                              onRemove: { Task { await clearPhoto() } }) {
                    AvatarView(member: profile.map(meSummary), size: 64)
                }
                Text(email ?? "").font(.tlCaption).foregroundStyle(tk.inkFaint).lineLimit(1)
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(tr("이름", "Name", "名前", "名称")).font(.tl(13, .medium)).foregroundStyle(tk.inkSecondary)
                TextField("", text: $name)
                    .submitLabel(.done)
                    .tlField()
                    .onChange(of: name) { _, v in if v.count > 30 { name = String(v.prefix(30)) } }
            }
            .padding(.top, 16)
            // 아이디는 이름과 달리 겹치면 안 돼서 바로 저장하지 않는다 — 시트에서 정하고, 쓰이고 있으면 그 자리에서 말한다
            VStack(alignment: .leading, spacing: 6) {
                Text(tr("아이디", "ID", "ID", "ID")).font(.tl(13, .medium)).foregroundStyle(tk.inkSecondary)
                Button { handleOpen = true } label: {
                    HStack {
                        Text(profile?.handle.map { "@\($0)" } ?? tr("아직 없어요 — 정하면 아이디로 초대받을 수 있어요", "Not set — set one so you can be invited by ID", "まだありません — 決めるとIDで招待を受けられます", "尚未设置 — 设置后即可通过 ID 被邀请"))
                            .font(.tl(15)).foregroundStyle(profile?.handle == nil ? tk.inkMuted : tk.ink)
                            .lineLimit(1)
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 12)).foregroundStyle(tk.inkFaint)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .tlField()
                .disabled(profile == nil)
            }
            .padding(.top, 12)
        }
    }

    private var themeCard: some View {
        PageCard {
            Text(tr("테마", "Theme", "テーマ", "主题")).font(.tlTitle).foregroundStyle(tk.ink)
            // 시스템 · 화이트 · 다크 — 3열 한 줄
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(Self.themes, id: \.key) { t in
                    let on = theme.preference == t.key
                    Button { pickTheme(t.key) } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(spacing: 4) {
                                ForEach(t.swatch, id: \.self) { hex in
                                    Circle().fill(Color(hex: hex)).frame(width: 16, height: 16)
                                        .overlay(Circle().strokeBorder(.black.opacity(0.1)))
                                }
                            }
                            Text(t.name).font(.tl(13, .medium)).foregroundStyle(tk.ink).lineLimit(1)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(10)
                        // 고른 표시는 accent 테두리 — surface-alt만으로는 어두운 테마에서 안 보인다
                        .background(on ? tk.accentSoft : .clear, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? tk.accent : tk.hairline))
                    }
                    .buttonStyle(PressScale(scale: 0.97))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.top, 12)
        }
    }

    /// 언어 — 고르는 순간 앱 전체가 그 언어로 다시 그려지고 계정에 저장된다(웹 /me와 같은 값)
    private var langCard: some View {
        PageCard {
            Text(tr("언어", "Language", "言語", "语言")).font(.tlTitle).foregroundStyle(tk.ink)
            HStack(spacing: 8) {
                ForEach(AppLang.allCases, id: \.self) { l in
                    let on = lang.lang == l
                    Button { pickLang(l) } label: {
                        Text(l.label).font(.tl(14, .medium)).foregroundStyle(tk.ink)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(on ? tk.accentSoft : .clear, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? tk.accent : tk.hairline))
                    }
                    .buttonStyle(PressScale(scale: 0.97))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.top, 12)
        }
    }

    /// 앱 푸시 — 웹 /me의 「알림」과 같은 값(계정에 저장)
    private var notifyCard: some View {
        PageCard {
            Text(tr("알림", "Notifications", "通知", "通知")).font(.tlTitle).foregroundStyle(tk.ink)
            VStack(spacing: 12) {
                settingToggle(tr("내 할 일 소식", "My to-dos", "自分のタスクのお知らせ", "我的待办动态"), isOn: notifyMy) {
                    notifyMy.toggle()
                    let next = notifyMy
                    Task { await save { try await api.updateProfile(notifyMyTodos: next) } onFail: { notifyMy = !next } }
                }
                settingToggle(tr("새 멤버·조직 소식", "New members and org updates", "新しいメンバー・チームのお知らせ", "新成员·团队动态"), isOn: notifyOrg) {
                    notifyOrg.toggle()
                    let next = notifyOrg
                    Task { await save { try await api.updateProfile(notifyOrg: next) } onFail: { notifyOrg = !next } }
                }
                settingToggle(tr("팀원이 올린 할 일", "Teammates' to-dos", "メンバーが追加したタスク", "成员添加的待办"), isOn: notifyTeam) {
                    notifyTeam.toggle()
                    let next = notifyTeam
                    Task { await save { try await api.updateProfile(notifyTeamTodos: next) } onFail: { notifyTeam = !next } }
                }
            }
            .padding(.top, 12)
        }
    }

    private var viewCard: some View {
        PageCard {
            Text(tr("화면", "What to show", "表示", "显示")).font(.tlTitle).foregroundStyle(tk.ink)
            VStack(spacing: 12) {
                settingToggle(tr("완료한 할 일도 보기", "Show completed to-dos", "完了したタスクも表示", "显示已完成的待办"), isOn: showDone) {
                    showDone.toggle()
                    let next = showDone
                    Task { await save { try await api.updateProfile(showDone: next) } onFail: { showDone = !next } }
                }
                settingToggle(tr("잠금화면에 크게 띄우기", "Show big on Lock Screen", "ロック画面に大きく表示", "在锁定屏幕上大字显示"), isOn: liveOn) {
                    toggleLiveActivity()
                }
            }
            .padding(.top, 12)
            // 기기에만 남는 값이라(계정에 저장하지 않는다) 언제 꺼지는지를 적어 둔다
            Text(tr("내 할 일 네 줄을 잠금화면 아래에 띄워요. 8시간 뒤 저절로 내려가요.",
                    "Pins your top four to-dos to the Lock Screen. Goes away after 8 hours.",
                    "自分のタスク4件をロック画面に表示します。8時間後に自動で消えます。",
                    "在锁定屏幕底部显示 4 条我的待办，8 小时后自动消失。"))
                .font(.tlCaption).foregroundStyle(tk.inkFaint)
                .padding(.top, 6)
        }
    }

    /// todolight Pro — 쓰는 중이면 기한과 관리, 아니면 알아보기
    private var proCard: some View {
        PageCard {
            Text("todolight Pro").font(.tlTitle).foregroundStyle(tk.ink)
            if let s = ProStore.shared.status, s.active {
                if let end = s.expiresAt {
                    Text(tr("\(end.formatted(.dateTime.year().month().day().locale(AppLang.locale)))까지 쓰고 있어요",
                            "Active until \(end.formatted(.dateTime.year().month().day().locale(AppLang.locale)))", "\(end.formatted(.dateTime.year().month().day().locale(AppLang.locale)))まで利用中です", "有效期至 \(end.formatted(.dateTime.year().month().day().locale(AppLang.locale)))"))
                        .font(.tlBodySm).foregroundStyle(tk.inkSecondary).padding(.top, 4)
                }
                if s.source == "apple" {
                    Button(tr("구독 관리", "Manage subscription", "サブスクリプションを管理", "管理订阅")) { manageOpen = true }
                        .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
                        .padding(.top, 12)
                } else if s.source == "web" {
                    Text(tr("웹에서 결제했어요. 해지도 웹에서 해요.", "Purchased on the web. Cancel it there.", "Webで購入しました。解約もWebで行います。", "已在网页上购买，请在网页上取消。"))
                        .font(.tlCaption).foregroundStyle(tk.inkMuted).padding(.top, 4)
                }
            } else {
                Text(tr("내가 방장인 조직에 \(FreeSeats.count)명 넘게 초대할 수 있어요.",
                        "Invite more than \(FreeSeats.count) people to orgs you own.", "自分がオーナーのチームに\(FreeSeats.count)人を超えて招待できます。", "你担任所有者的团队可以邀请超过 \(FreeSeats.count) 人。"))
                    .font(.tlBodySm).foregroundStyle(tk.inkSecondary).padding(.top, 4)
                Button(tr("알아보기", "Learn more", "詳しく見る", "了解详情")) { proOpen = true }
                    .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
                    .padding(.top, 12)
            }
        }
    }

    /// 약관 — 심사자는 앱 안에서도 닿을 수 있기를 본다. 웹 페이지를 그대로 연다(로그인 없이 열린다).
    private var legalCard: some View {
        PageCard {
            Text(tr("약관", "Legal", "規約", "条款")).font(.tlTitle).foregroundStyle(tk.ink)
            VStack(spacing: 0) {
                legalLink(tr("이용약관", "Terms of Service", "利用規約", "服务条款"), "legal/terms")
                legalLink(tr("개인정보 처리방침", "Privacy Policy", "プライバシーポリシー", "隐私政策"), "legal/privacy")
            }
            .padding(.top, 8)
        }
    }

    /// 문의 — 메일 앱을 바로 연다(웹과 같다). 폼을 따로 두면 서버에 메일 발송 수단을 붙여야 하고
    /// 답장 주소를 또 물어야 한다. 메일 앱이면 보낸 사람 주소가 곧 답장 주소다.
    private var contactCard: some View {
        PageCard {
            Text(tr("문의", "Contact", "お問い合わせ", "联系我们")).font(.tlTitle).foregroundStyle(tk.ink)
            VStack(spacing: 0) {
                mailRow(tr("의견 보내기", "Send feedback", "ご意見を送る", "发送意见"),
                        subject: tr("[todolight] 의견", "[todolight] Feedback", "[todolight] ご意見", "[todolight] 意见反馈"))
                mailRow(tr("개인정보 문의", "Privacy inquiry", "個人情報のお問い合わせ", "隐私问题咨询"),
                        subject: tr("[todolight] 개인정보 문의", "[todolight] Privacy inquiry", "[todolight] 個人情報のお問い合わせ", "[todolight] 隐私问题咨询"))
            }
            .padding(.top, 8)
            Text(tr("메일 앱이 열려요 · \(AppConfig.contactEmail)", "Opens your mail app · \(AppConfig.contactEmail)", "メールアプリが開きます · \(AppConfig.contactEmail)", "将打开邮件应用 · \(AppConfig.contactEmail)"))
                .font(.tlCaption).foregroundStyle(tk.inkFaint)
                .padding(.top, 4)
        }
    }

    /// 맨 아래 — 매일 만지는 설정과 평생 한 번 누를 버튼을 떨어뜨려 둔다.
    private var deleteCard: some View {
        // 버튼 하나만(웹과 같다) — 제목을 달면 버튼과 같은 말이 두 번 보인다. 설명은 확인 시트가 한다
        Button(tr("계정 삭제", "Delete account", "アカウント削除", "删除账号")) { deleteOpen = true }
            .buttonStyle(TLButtonStyle(variant: .danger, fill: true))
    }

    // MARK: 조각

    /// 잠금화면 라이브 액티비티 — 계정이 아니라 이 기기의 일이라 서버에 저장하지 않는다
    private func toggleLiveActivity() {
        if liveOn {
            liveOn = false
            Task { await MyTodosActivity.endAll() }
            return
        }
        guard MyTodosActivity.isAllowed else {
            toast = tr("설정 > todolight > 실시간 현황을 켜 주세요.", "Turn on Live Activities in Settings > todolight.",
                       "設定 > todolight > ライブアクティビティをオンにしてください。", "请在 设置 > todolight 中打开“实时活动”。")
            return
        }
        do {
            try MyTodosActivity.start()
            liveOn = true
        } catch {
            toast = tr("잠금화면에 띄우지 못했어요. 잠시 뒤 다시 해 주세요.", "Couldn't show it on the Lock Screen. Try again shortly.",
                       "ロック画面に表示できませんでした。しばらくしてからもう一度お試しください。", "无法在锁定屏幕上显示，请稍后再试。")
        }
    }


    private func settingToggle(_ label: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                CheckBox(checked: isOn)
                Text(label).font(.tlBodySm).foregroundStyle(tk.ink)
                Spacer()
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(PressScale(scale: 0.98))
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private func legalLink(_ label: String, _ path: String) -> some View {
        Link(destination: AppConfig.legalURL(path)) {
            HStack {
                Text(label).font(.tlBodySm).foregroundStyle(tk.ink)
                Spacer()
                Image(systemName: "arrow.up.right").font(.system(size: 12)).foregroundStyle(tk.inkFaint)
            }
            .frame(minHeight: 44)
        }
    }


    private func mailRow(_ label: String, subject: String) -> some View {
        Button { sendMail(subject: subject) } label: {
            HStack {
                Text(label).font(.tlBodySm).foregroundStyle(tk.ink)
                Spacer()
                Image(systemName: "envelope").font(.system(size: 12)).foregroundStyle(tk.inkFaint)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
    }

    // MARK: 동작

    /// 본문 끝에 계정 ID와 앱 버전을 미리 적어 둔다 — "제 계정이 이상해요"에 바로 찾아볼 수 있게.
    /// 메일 앱을 지운 기기면 열리지 않는다 — 그때는 주소를 복사해 두고 알린다(조용히 아무 일도 안 일어나면 고장처럼 보인다).
    private func sendMail(subject: String) {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let footer = tr("계정 ID: \(userId)", "Account ID: \(userId)", "アカウントID: \(userId)", "账号 ID：\(userId)")
        var c = URLComponents()
        c.scheme = "mailto"
        c.path = AppConfig.contactEmail
        c.queryItems = [
            URLQueryItem(name: "subject", value: subject),
            URLQueryItem(name: "body", value: "\n\n\n—\n\(footer)\niOS \(version)"),
        ]
        guard let url = c.url else { return }
        openURL(url) { accepted in
            if !accepted {
                UIPasteboard.general.string = AppConfig.contactEmail
                toast = tr("메일 앱이 없어서 주소를 복사했어요", "No mail app found, so we copied the address", "メールアプリがないため、アドレスをコピーしました", "没有邮件应用，已复制邮箱地址")
            }
        }
    }

    /// 앱이 이 화면에서 바로 열리면 로그인 세션이 아직 준비되기 전이라 첫 조회가 실패할 수 있다.
    /// 한 번 실패로 끝내면 이름 칸이 빈 채로 남는다 — 잠깐씩 기다리며 몇 번 더 묻는다.
    private func load() async {
        var fetched: Profile?
        for attempt in 0..<4 {
            if let p = try? await api.fetchMyProfile() { fetched = p; break }
            try? await Task.sleep(for: .milliseconds(300 << attempt))
            if Task.isCancelled { return }
        }
        guard let p = fetched else { return }
        profile = p
        name = p.displayName
        savedName = p.displayName
        showDone = p.showDone
        notifyMy = p.notifyMyTodos ?? true
        notifyOrg = p.notifyOrg ?? true
        notifyTeam = p.notifyTeamTodos ?? false
        photoURL = p.avatarUrl
    }

    /// 글자마다 보내면 서버를 두들긴다 — 입력이 700ms 멎으면 조용히 보낸다.
    /// `task(id: name)`가 새 글자마다 이전 대기를 취소하므로 마지막 값만 나간다.
    private func saveNameAfterPause() async {
        let next = name.trimmingCharacters(in: .whitespaces)
        guard profile != nil, !next.isEmpty, next != savedName else { return }
        try? await Task.sleep(for: .milliseconds(700))
        guard !Task.isCancelled else { return }
        let before = savedName
        savedName = next
        await save { try await api.updateProfile(displayName: next) } onFail: {
            savedName = before
            name = before
        }
        if let profile, profile.displayName == next { MyProfileChange.shared.publish(profile) }
    }

    private func pickLang(_ next: AppLang) {
        let before = lang.lang
        guard next != before else { return }
        Task {
            // 저장이 먼저다 — 루트가 다시 그려지면 이 화면의 Task가 끊길 수 있다
            do {
                _ = try await api.updateProfile(locale: next.rawValue)
                lang.lang = next
            } catch {
                toast = BoardStore.message(error)
            }
        }
    }

    private func pickTheme(_ key: String) {
        let before = theme.preference
        theme.preference = key
        Task { await save { try await api.updateProfile(theme: key) } onFail: { theme.preference = before } }
    }

    private func save(_ request: () async throws -> Profile, onFail: () -> Void) async {
        do { profile = try await request() } catch {
            onFail()
            toast = BoardStore.message(error)
        }
    }

    /// 고른 사진을 읽어 맞추는 창(`PhotoCropper`)을 띄운다. 거기서 「완료」를 눌러야 올라간다.
    private func adjust(_ item: PhotosPickerItem) async {
        photoItem = nil
        uploading = true
        defer { uploading = false }
        let data = try? await item.loadTransferable(type: Data.self)
        let photo = if let data { await PickedPhoto.load(data) } else { PickedPhoto?.none }
        await Self.pickerClosed()
        if let photo { picked = photo } else { toast = Self.unreadable }
    }

    /// 사진 고르는 창이 다 내려갈 때까지. 내려가는 중에 다음 창을 띄우면 그 창이 세이프 에어리어를 잃어
    /// 제목이 다이내믹 아일랜드에 가린다. 걸리는 시간은 그때그때 달라 시간이 아니라 창을 본다(최대 3초).
    private static func pickerClosed() async {
        let root = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first?.rootViewController
        for _ in 0..<60 where root?.presentedViewController != nil {
            try? await Task.sleep(for: .milliseconds(50))
        }
    }

    private static var unreadable: String { tr("사진을 읽지 못했어요", "Couldn't read that photo", "写真を読み込めませんでした", "无法读取这张照片") }

    /// 맞춘 자리(`square`)를 정사각형으로 잘라 640px로 줄여 올린다(폰 사진 3~5MB → 100KB 안팎).
    /// 눌러서 크게 보므로(`PhotoViewer`) 256px로는 흐리다. 웹 `AVATAR_SIZE`와 같은 값.
    /// 경로는 웹과 같은 `{userId}/avatar.webp` 하나 — 사람마다 파일이 하나라 웹의 "삭제"가 그대로 지운다.
    /// iOS는 WebP를 **쓸** 수 없어 내용은 JPEG이고 content-type으로 알린다(브라우저는 타입을 본다).
    private func upload(_ image: UIImage, square: CGRect) async {
        uploading = true
        defer { uploading = false }
        do {
            let jpeg = Self.squareJPEG(image, square: square, side: 640)
            let storage = Backend.shared.supabase.storage.from("avatars")
            let path = "\(userId)/avatar.webp"
            try await storage.upload(path, data: jpeg, options: FileOptions(contentType: "image/jpeg", upsert: true))
            // 경로가 늘 같아 브라우저·AsyncImage가 옛 사진을 캐시한다 — 주소 끝을 바꿔 무효화한다
            let url = try storage.getPublicURL(path: path).absoluteString + "?v=\(Int(Date().timeIntervalSince1970 * 1000))"
            // 올린 그림을 그 주소로 먼저 들고 있는다 — 탭바·보드가 다시 내려받는 동안 첫 글자로 깜빡이지 않게
            if let image = UIImage(data: jpeg), let key = URL(string: url) { ImageMemo.shared.put(image, for: key) }
            let saved = try await api.updateProfile(avatarUrl: .set(url))
            profile = saved
            photoURL = url
            MyProfileChange.shared.publish(saved)
            toast = tr("사진을 바꿨어요", "Photo updated", "写真を変更しました", "已更换照片")
        } catch {
            toast = BoardStore.message(error)
        }
    }

    private func clearPhoto() async {
        uploading = true
        defer { uploading = false }
        do {
            _ = try await Backend.shared.supabase.storage.from("avatars").remove(paths: ["\(userId)/avatar.webp"])
            let saved = try await api.updateProfile(avatarUrl: .clear)
            profile = saved
            photoURL = nil
            MyProfileChange.shared.publish(saved)
            toast = tr("사진을 지웠어요", "Photo removed", "写真を削除しました", "已删除照片")
        } catch {
            toast = BoardStore.message(error)
        }
    }

    /// 가운데를 자른다 — 조직 아이콘이 쓴다
    static func squareJPEG(_ data: Data, side: CGFloat) -> Data? {
        guard let image = UIImage(data: data) else { return nil }
        return squareJPEG(image, square: PhotoCrop(size: image.size).sourceSquare, side: side)
    }

    static func squareJPEG(_ image: UIImage, square: CGRect, side: CGFloat) -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).jpegData(withCompressionQuality: 0.85) { _ in
            let scale = side / square.width
            image.draw(in: CGRect(x: -square.minX * scale, y: -square.minY * scale,
                                  width: image.size.width * scale, height: image.size.height * scale))
        }
    }

    private func meSummary(_ p: Profile) -> MemberSummary {
        MemberSummary(userId: userId, role: .member, displayName: name, avatarColor: p.avatarColor, avatarUrl: photoURL, email: email)
    }

    /// 웹 `lib/themes.ts`의 THEMES — 이름은 messages/ko.json `me.theme.names`
    private static var themes: [(key: String, name: String, swatch: [String])] { [
        ("system", tr("시스템", "System", "システム", "跟随系统"), ["#ffffff", "#101010", "#8a8a8a"]),
        ("ink", tr("화이트", "Light", "ライト", "浅色"), ["#ffffff", "#f4f2ee", "#14120f"]),
        ("ink-dark", tr("다크", "Dark", "ダーク", "深色"), ["#101010", "#232221", "#f5f2ec"]),
    ] }
}

/// 계정 삭제 확인 — "정말 삭제할까요?"만 묻지 않고 **무슨 일이 벌어지는지** 적는다.
private struct DeleteAccountSheet: View {
    @Environment(\.tokens) private var tk
    @Environment(\.dismiss) private var dismiss
    let onDeleted: () async -> Void
    @State private var deleting = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(tr("계정 삭제", "Delete account", "アカウント削除", "删除账号")).font(.tlTitle).foregroundStyle(tk.ink)
            VStack(alignment: .leading, spacing: 8) {
                ForEach([
                    tr("로그인 정보와 이름·이메일·프로필 사진을 지워요. 다시 로그인할 수 없어요.", "Your sign-in details, name, email, and profile photo are deleted. You will not be able to sign in again.", "ログイン情報と名前・メールアドレス・プロフィール写真を削除します。再びログインすることはできません。", "将删除登录信息以及名字、邮箱和头像，之后无法再登录。"),
                    tr("방장으로 있는 조직은 남은 멤버 중 먼저 들어온 관리자에게 방장을 넘겨요.", "Orgs you own are handed to the longest-standing admin among the remaining members.", "オーナーを務めているチームは、残ったメンバーのうち最も早く参加した管理者にオーナーを引き継ぎます。", "你担任所有者的团队，会把所有者转交给剩余成员中最早加入的管理员。"),
                    tr("나 혼자인 조직은 그 조직의 할 일과 함께 지워요.", "Orgs where you are the only member are deleted, along with their to-dos.", "自分しかいないチームは、そのチームのタスクと一緒に削除します。", "只有你一个人的团队，会连同其中的待办一起删除。"),
                    tr("팀에 남긴 할 일과 메모는 이름 없이 남아요 — 팀의 기록이 나 때문에 바뀌면 안 되니까요.", "To-dos and notes you left with your team stay, without your name — your team's records shouldn't change because you left.", "チームに残したタスクやメモは名前なしで残ります。自分が抜けたことでチームの記録が変わってはいけないからです。", "你在团队中留下的待办和备注会以匿名方式保留 — 团队的记录不应因为你离开而改变。"),
                ], id: \.self) { Text($0).font(.tlBodySm).foregroundStyle(tk.ink) }
            }
            .padding(14)
            .background(tk.canvasSoft, in: RoundedRectangle(cornerRadius: 12))
            Text(tr("이 동작은 되돌릴 수 없어요.", "This cannot be undone.", "この操作は元に戻せません。", "此操作无法撤销。")).font(.tlCaption).foregroundStyle(tk.danger)
            if let error { Text(error).font(.tlCaption).foregroundStyle(tk.danger) }
            HStack(spacing: 8) {
                Button(tr("취소", "Cancel", "キャンセル", "取消")) { dismiss() }
                    .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
                Button(deleting ? tr("지우는 중…", "Deleting…", "削除中…", "正在删除…") : tr("삭제할래요", "Delete", "削除する", "确认删除")) { Task { await run() } }
                    .buttonStyle(TLButtonStyle(variant: .danger, fill: true))
            }
            .disabled(deleting)
        }
        .padding(20)
        .frame(maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium, .large])
        .presentationBackground { tk.glassBgStrong.background(.regularMaterial) }
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(deleting)
    }

    /// 성공하면 서버에서 세션이 이미 죽었다 — 로컬 세션도 지워 로그인 화면으로 보낸다.
    private func run() async {
        deleting = true
        do {
            try await Backend.shared.api.deleteMyAccount()
            await onDeleted()
        } catch {
            self.error = BoardStore.message(error)
            deleting = false
        }
    }
}

extension Color {
    /// `#rrggbb` — 테마 미리보기 스와치 전용(웹 THEMES의 값을 그대로 옮긴다)
    init(hex: String) {
        let n = Int(hex.dropFirst(), radix: 16) ?? 0
        self.init(.sRGB, red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255)
    }
}


/// 불러오는 동안만 깜빡인다 — 다 오면 원래 모습 그대로
private struct PulseWhile: ViewModifier {
    let active: Bool
    func body(content: Content) -> some View {
        if active { content.skeletonPulse() } else { content }
    }
}
