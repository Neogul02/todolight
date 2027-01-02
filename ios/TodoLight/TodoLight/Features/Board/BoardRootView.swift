import SwiftUI
import TodoLightKit

/// 로그인 뒤 첫 화면 — 조직을 고르고 그 조직의 보드를 띄운다.
/// 마지막으로 보던 조직을 기억한다(웹의 `todolight_active_org`와 같은 역할).
struct BoardRootView: View {
    let userId: String
    @Environment(SessionStore.self) private var session
    @AppStorage("activeOrgId") private var storedOrgId = ""
    @State private var orgs: [OrganizationSummary]?
    @State private var error: String?
    @State private var path: [AppRoute] = []
    /// 받은 초대 — 프로필 시트와 조직 0개 화면이 같이 본다. 있으면 탭바 아바타에 빨간 점
    @State private var invites: [OrgInvite] = []
    /// 푸시한 화면에서 보드로 돌아올 때마다 올린다 — BoardView가 그 신호로 다시 읽는다
    @State private var refreshToken = 0
    /// 아이디가 없다 — 한 번 묻는다(가입 때 고른 아이디가 쓰이고 있었거나, 아이디가 생기기 전에 가입한 사람)
    @State private var askHandle = false
    @State private var handleChecked = false
    /// 아이디를 물을 일이 없다고 확인됐다 — 그때만 잠금화면 안내를 띄운다(팝업 두 개를 잇따라 띄우지 않는다)
    @State private var tipAllowed = false
    /// 언어를 바꾸면 루트가 새로 만들어진다 — 내 설정에서 바꿨으면 거기로 돌아와야 한다.
    /// `@SceneStorage`로 두면 앱을 새로 켤 때도 복원돼서 보드 대신 설정 화면으로 열렸다 — 메모리에만 둔다
    @MainActor private static var savedRoute = ""

    private var activeOrg: OrganizationSummary? {
        orgs?.first { $0.id == storedOrgId } ?? orgs?.first
    }

    var body: some View {
        NavigationStack(path: $path) {
            content
                .toolbar(.hidden, for: .navigationBar)
                .onAppear { if Self.savedRoute == "me", path.isEmpty { path = [.me] } }
                // 초대 링크로 열렸다 — 로그인 전에 눌렀으면 로그인해서 이 화면이 처음 뜰 때 이어진다
                .onAppear { openJoin() }
                .onChange(of: JoinRequest.shared.code) { _, _ in openJoin() }
                .onChange(of: path) { old, p in
                    Self.savedRoute = p.last == .me ? "me" : ""
                    if p.isEmpty && !old.isEmpty { refreshToken += 1 }
                }
                .navigationDestination(for: AppRoute.self) { route in
                    switch route {
                    case .me: MeView(userId: userId).appTopBar(tr("내 설정", "Settings", "設定", "我的设置"))
                    case .team:
                        if let org = activeOrg {
                            TeamView(org: org, userId: userId, onOrgsChanged: loadOrgs, onLeftOrg: leftOrg)
                                .appTopBar(tr("조직", "Org", "チーム", "团队"))
                        }
                    case .newOrg:
                        NewOrgView(userId: userId) { id in
                            // 목록을 먼저 받는다 — id를 먼저 정하면 아직 목록에 없어 첫 조직의 보드가 잠깐 섰다가 버려진다
                            await loadOrgs()
                            storedOrgId = id
                        }
                        .appTopBar(tr("새 조직 만들기", "New org", "新しいチームを作る", "创建新团队"))
                    case .join:
                        JoinView { id in
                            await loadOrgs()
                            storedOrgId = id
                            path.removeAll()
                        }
                        .appTopBar(tr("초대 코드 입력", "Enter invite code", "招待コードを入力", "输入邀请码"))
                    }
                }
        }
    }

    @ViewBuilder private var content: some View {
        Group {
            if let org = activeOrg {
                BoardView(org: org, orgs: orgs ?? [], userId: userId, invites: invites, refreshToken: refreshToken,
                          canShowTip: tipAllowed && path.isEmpty,
                          onSwitchOrg: { storedOrgId = $0 }, onOpen: { path.append($0) }, onRespond: respond)
                    // 조직을 바꾸면 상태·채널을 통째로 새로 — 다른 조직의 행이 섞일 틈을 없앤다
                    .id(org.id)
            } else if orgs != nil {
                NoOrgView(invites: invites, onRespond: respond,
                          onCreate: { path.append(.newOrg) }, onEnterCode: { path.append(.join) }, onSignOut: { Task { await session.signOut() } })
            } else if let error {
                ContentUnavailableView {
                    Label(error, systemImage: "wifi.exclamationmark")
                } actions: {
                    Button(tr("다시 시도", "Try again", "再試行", "重试")) { Task { await loadOrgs() } }
                }
            } else {
                // 조직 목록을 받는 동안 — 곧 뜰 보드와 같은 모양으로 자리를 잡아 둔다(스피너 대신)
                BoardSkeleton()
            }
        }
        .task { await loadOrgs() }
        .sheet(isPresented: $askHandle) { HandleSheet(current: nil) { _ in } }
        // 로그인한 뒤에 묻는다 — 로그인 화면에서 먼저 물으면 무엇의 알림인지 모른 채 거절한다
        .task { Push.shared.start() }
        // 다른 기기에서의 갱신·환불을 받고, 가진 구독을 서버에 맞춘다
        .task { if AppConfig.purchasesEnabled { ProStore.shared.start() } }
        // 알림을 눌러 열렸으면 그 조직으로(화면 안쪽 이동은 BoardView가 한다)
        .onChange(of: Push.shared.pending) { _, route in
            if let id = route?.orgId, orgs?.contains(where: { $0.id == id }) == true { storedOrgId = id }
        }
    }

    private func loadOrgs() async {
        error = nil
        // 마지막으로 받은 목록으로 보드부터 띄운다 — 서버가 잠들어 있으면 응답까지 몇 초 걸리는데,
        // 그동안 회색 상자만 보이던 게 앱을 열 때마다 반복됐다. 새 목록이 오면 그 위에 덮는다.
        // (로그아웃하면 캐시를 통째로 지우므로 다른 계정의 조직이 비칠 일은 없다)
        if orgs == nil { orgs = OfflineCache.load([OrganizationSummary].self, key: "orgs") }
        // 앱을 열고 처음 한 번은 보드와 같은 요청 하나로 받는다(LaunchBootstrap). 실패하면 아래 예전 경로로
        if let first = await LaunchBootstrap.shared.takeOrgs(lastOrgId: storedOrgId.isEmpty ? nil : storedOrgId) {
            orgs = first.orgs
            OfflineCache.save(first.orgs, as: "orgs")
            invites = first.invites
            checkHandle(first.profile)
            return
        }
        async let list = Backend.shared.api.fetchMyOrgs()
        async let mine = try? Backend.shared.api.fetchMyInvites()
        async let me: Profile? = handleChecked ? nil : (try? await Backend.shared.api.fetchMyProfile())
        do {
            let fresh = try await list
            orgs = fresh
            OfflineCache.save(fresh, as: "orgs")
        } catch {
            // 캐시로 이미 그리고 있으면 그대로 둔다(보드는 자기 캐시로 그린다)
            if orgs == nil { self.error = BoardStore.message(error) }
        }
        if let mine = await mine { invites = mine.filter { $0.status == .pending } }
        if let me = await me { checkHandle(me) }
    }

    private func openJoin() {
        guard JoinRequest.shared.code != nil else { return }
        askHandle = false
        path = [.join]
    }

    /// 앱을 열고 한 번만 본다 — 「나중에」를 눌렀으면 다음에 앱을 열 때까지 다시 묻지 않는다
    private func checkHandle(_ p: Profile) {
        // 초대 링크로 들어온 참이면 참여부터 — 시트가 그 화면을 덮지 않게 다음에 목록을 읽을 때 묻는다
        guard !handleChecked, path.last != .join else { return }
        handleChecked = true
        if p.handle == nil { askHandle = true } else { tipAllowed = true }
    }

    /// 수락하면 그 조직으로 바로 옮긴다 — 조직을 바꾸는 곳과 초대를 받는 곳이 같아야 "어디서 하더라"가 없다.
    /// 실패하면 이유를 돌려준다(초대 목록이 그 자리에 적는다).
    private func respond(_ inv: OrgInvite, _ accept: Bool) async -> String? {
        do {
            let res = try await Backend.shared.api.respondToInvite(inviteId: inv.id, accept: accept)
            invites.removeAll { $0.id == inv.id }
            await loadOrgs()
            if accept, let id = res.orgId { storedOrgId = id }
            return nil
        } catch {
            return BoardStore.message(error)
        }
    }

    /// 조직을 지웠거나 나왔다 — 조직 화면부터 닫고 목록을 다시 읽는다. 순서를 뒤집으면 마지막 조직일 때
    /// 조직 화면이 먼저 사라져(활성 조직이 없다) 닫을 화면도 없이 빈 페이지에 남는다.
    private func leftOrg() async {
        path.removeAll()
        await loadOrgs()
    }
}

/// 보드 밖의 화면들. 웹에서 팀·내 설정·새 조직이 따로 라우트인 것과 같은 묶음이다 —
/// 어쩌다 한 번 들어와 볼일 보고 나가는 화면이라 평범한 상단 바(뒤로가기)를 둔다.
enum AppRoute: Hashable {
    case me, team, newOrg, join
}

/// 조직이 하나도 없을 때 — 막다른 길이 되지 않게 받은 초대와 새 조직 만들기를 같이 둔다
private struct NoOrgView: View {
    @Environment(\.tokens) private var tk
    let invites: [OrgInvite]
    let onRespond: (OrgInvite, Bool) async -> String?
    let onCreate: () -> Void
    let onEnterCode: () -> Void
    let onSignOut: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                // 초대가 와 있으면 그게 할 일이다 — 초대받고 막 가입한 사람이 조직을 새로 만드는 길로 새지 않게
                VStack(alignment: .leading, spacing: 6) {
                    Text(invites.isEmpty ? tr("아직 조직이 없어요", "No orgs yet", "まだチームがありません", "还没有团队") : tr("초대가 와 있어요", "You've been invited", "招待が届いています", "你收到了邀请"))
                        .font(.tl(22, .bold)).foregroundStyle(tk.ink)
                }
                ReceivedInvites(invites: invites, onRespond: onRespond)
                Button(tr("조직 만들기", "Create an org", "チームを作る", "创建团队"), action: onCreate)
                    .buttonStyle(TLButtonStyle(variant: invites.isEmpty ? .primary : .outline, fill: true))
                Button(tr("초대 코드 입력", "Enter invite code", "招待コードを入力", "输入邀请码"), action: onEnterCode)
                    .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
                Button(tr("로그아웃", "Sign out", "ログアウト", "退出登录"), action: onSignOut).buttonStyle(TLButtonStyle(variant: .outline, fill: true))
            }
            .padding(24)
            .padding(.top, 40)
        }
        .background(CanvasBackground())
    }
}

extension View {
    /// 웹 팀·설정 화면의 상단 바 — 뒤로가기 + 제목. 색은 테마 토큰을 따른다.
    func appTopBar(_ title: String) -> some View {
        modifier(AppTopBar(title: title))
    }
}

private struct AppTopBar: ViewModifier {
    @Environment(\.tokens) private var tk
    let title: String

    func body(content: Content) -> some View {
        content
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(tk.glassBg, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
    }
}
