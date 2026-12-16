import SwiftUI
import TodoLightKit

/// 멤버별 컬럼을 좌우로 미는 보드 — 한 화면에 한 명, **내 컬럼이 항상 첫 번째**.
///
/// 웹 모바일 보드와 같은 구조: 위에는 헤더 없이 멤버 칩 줄, 아래에는 떠 있는 알약 하나
/// (보드 · 달력 · 가계부 | 프로필). 조직 바꾸기·로그아웃은 프로필 시트 안에 모여 있다.
struct BoardView: View {
    let org: OrganizationSummary
    let orgs: [OrganizationSummary]
    let onSwitchOrg: (String) -> Void
    let onOpen: (AppRoute) -> Void
    let invites: [OrgInvite]
    let onRespond: (OrgInvite, Bool) async -> String?
    /// 설정·조직 화면에서 돌아올 때마다 바뀐다 — 그 화면들이 바꾼 값(가계부 쓰기·완료 보기·멤버)을 다시 읽는 신호
    let refreshToken: Int
    @Environment(\.scenePhase) private var scenePhase

    @Environment(SessionStore.self) private var session
    @Environment(ThemeStore.self) private var theme
    @Environment(LangStore.self) private var lang
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var store: BoardStore
    @State private var page: String?
    /// 멤버 칩 순서 바꾸기(꾹 눌러 가로로 끌기)
    @State private var chipReorder = ReorderState(axis: .horizontal)
    @State private var handoffTodo: Todo?
    @State private var givingTodo: Todo?
    @State private var menuOpen = false
    @State private var searchOpen = false
    /// 보드 · 달력 · 가계부는 라우트가 아니라 한 화면의 패널이다(웹 ViewPager) — 바꿔도 상태가 남는다
    @State private var pane: AppPane = .board
    @State private var paneWidth: CGFloat = 0
    /// 처음 열릴 때 마운트하고 그 뒤로는 유지한다 — 한 번도 안 본 패널은 쿼리도 안 돈다
    @State private var mounted: Set<AppPane> = [.board]
    @State private var calendar: CalendarStore?
    @State private var ledger: LedgerStore?

    init(org: OrganizationSummary, orgs: [OrganizationSummary], userId: String, invites: [OrgInvite],
         refreshToken: Int,
         onSwitchOrg: @escaping (String) -> Void, onOpen: @escaping (AppRoute) -> Void,
         onRespond: @escaping (OrgInvite, Bool) async -> String?) {
        self.refreshToken = refreshToken
        self.org = org
        self.orgs = orgs
        self.invites = invites
        self.onSwitchOrg = onSwitchOrg
        self.onOpen = onOpen
        self.onRespond = onRespond
        _store = State(initialValue: BoardStore(orgId: org.id, orgName: org.name, userId: userId))
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            CanvasBackground()

            VStack(spacing: 0) {
                switch store.phase {
                case .loading:
                    BoardSkeleton()
                case .failed(let message):
                    VStack(spacing: 12) {
                        Text(message).font(.tlBodySm).foregroundStyle(tk.inkMuted)
                        Button(tr("다시 시도", "Try again", "再試行", "重试")) { Task { await start() } }.buttonStyle(TLButtonStyle(variant: .outline))
                    }
                    .frame(maxHeight: .infinity)
                case .ready:
                    if store.offline { offlineStrip }
                    ZStack {
                        VStack(spacing: 0) {
                            chips
                            pager
                        }
                        .paneSlot(.board, current: pane, width: paneWidth, reduce: reduce)
                        if mounted.contains(.calendar), let calendar {
                            Group {
                                if store.showCalendar {
                                    CalendarView(board: store, store: calendar, onHandoff: { handoffTodo = $0 })
                                } else {
                                    PanelOffNotice(title: tr("달력을 꺼 두셨어요", "The calendar is turned off", "カレンダーをオフにしています", "你已关闭日历")) { onOpen(.me) }
                                }
                            }
                            .paneSlot(.calendar, current: pane, width: paneWidth, reduce: reduce)
                        }
                        if mounted.contains(.ledger), let ledger {
                            Group {
                                if store.showLedger {
                                    LedgerView(board: store, store: ledger)
                                } else {
                                    PanelOffNotice(title: tr("가계부를 꺼 두셨어요", "The ledger is turned off", "支出をオフにしています", "你已关闭支出")) { onOpen(.me) }
                                }
                            }
                            .paneSlot(.ledger, current: pane, width: paneWidth, reduce: reduce)
                        }
                    }
                    // 웹 ViewPager와 같은 가로 트랙 — 세 패널이 나란히 서 있고 미는 건 위치뿐이다.
                    // 탭바의 스프링 대신 웹과 같은 곡선으로 민다(두 앱 손맛을 맞춘다)
                    .animation(reduce ? Motion.quick : Motion.paneSlide, value: pane)
                    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { paneWidth = $0 }
                    .clipped()
                }
            }

            VStack(spacing: 8) {
                banner
                // 가계부를 끄면 칸이 사라진다 — 다만 보고 있는 동안에는 남긴다(다른 기기에서 끄면 나갈 길이 없어진다)
                TabBar(pane: pane, onSelect: show, me: store.me, showCalendar: store.showCalendar || pane == .calendar,
                       showLedger: store.showLedger || pane == .ledger,
                       hasInvites: !invites.isEmpty,
                       onSearch: { searchOpen = true },
                       onProfile: { menuOpen = true })
            }
            // 키보드가 올라와도 탭바는 화면 밑에 남는다(키보드 뒤로 숨는다). 따라 올라오면
            // 메모 고치기의 저장 버튼처럼 바로 위의 입력 줄을 덮는다.
            .ignoresSafeArea(.keyboard, edges: .bottom)
        }
        .task { await start() }
        .onDisappear {
            Task {
                await store.stopRealtime()
                await ledger?.stopRealtime()
            }
        }
        .onChange(of: refreshToken) { _, _ in Task { await store.load() } }
        // 앱이 비켜 있던 사이(위젯 체크·웹·팀원) 바뀐 건 소켓이 잠들어 있어 안 온다 — 돌아오면 한 번 맞춘다
        .onChange(of: scenePhase) { old, now in
            if now == .active && old != .active { Task { await store.load() } }
        }
        // 잠금화면 "할 일 추가" — 다른 패널·다른 사람 컬럼을 보고 있었어도 내 컬럼으로(추가 칸은 그 컬럼이 연다)
        // 알림을 눌러 열렸을 때 — 일정이면 달력, 초대면 메뉴, 나머지는 보드
        // 조직을 바꾸며 새로 그려졌으면 onChange가 안 불리므로 나타날 때도 본다
        .onChange(of: Push.shared.pending) { _, route in openFromPush(route) }
        .onAppear { openFromPush(Push.shared.pending) }
        .onChange(of: QuickAdd.shared.pending) { _, now in
            guard now else { return }
            pane = .board
            page = store.userId
        }
        // 연결이 돌아오는 순간 쌓아 둔 쓰기를 보내고 서버 상태로 맞춘다(load가 먼저 보낸다)
        .onChange(of: Connectivity.shared.online) { _, up in if up { Task { await store.load() } } }
        .onChange(of: store.themePreference) { _, pref in if let pref { theme.preference = pref } }
        .onChange(of: store.localePreference) { _, pref in
            if let pref, let next = AppLang(rawValue: pref), next != lang.lang { lang.lang = next }
        }
        // 탭바가 아닌 길(알림·잠금화면)로 바뀐 경우의 안전망 — 탭바는 `show`가 미리 마운트한다
        .onChange(of: pane) { _, next in prepare(next) }
        .sheet(item: $handoffTodo) { todo in
            HandoffSheet(todo: todo, ownerName: store.member(todo.ownerId)?.displayName ?? tr("팀원", "Teammate", "メンバー", "成员")) {
                store.handOff(todo, note: $0)
            }
        }
        .sheet(item: $givingTodo) { todo in
            GiveSheet(todo: todo, candidates: store.members.filter { $0.userId != todo.ownerId }) {
                store.give(todo, to: $0, note: $1)
            }
        }
        // 할 일 검색 — 끝낸 일까지 제목·메모에서 찾는다. 조직을 바꾸면 BoardView가 새로 그려져 검색도 처음부터다
        .sheet(isPresented: $searchOpen) {
            SearchSheet(store: store)
        }
        .sheet(isPresented: $menuOpen) {
            ProfileSheet(me: store.me, org: org, orgs: orgs, invites: invites, onRespond: { inv, accept in
                let error = await onRespond(inv, accept)
                // 수락이 실제로 됐을 때만 닫는다 — 실패했는데 닫으면 아무 일도 없던 것처럼 보인다
                if accept && error == nil { menuOpen = false }
                return error
            }, onSwitchOrg: { id in
                menuOpen = false
                onSwitchOrg(id)
            }, onOpen: { route in
                menuOpen = false
                onOpen(route)
            }, onSignOut: { Task { await session.signOut() } })
        }
    }

    /// 오프라인 띠 — 지금 보는 게 마지막 상태라는 것, 쌓아 둔 쓰기가 몇 개인지를 한 줄로
    private var offlineStrip: some View {
        HStack(spacing: 6) {
            Image(systemName: "wifi.slash").font(.system(size: 11, weight: .semibold))
            Text(store.queuedCount > 0
                 ? tr("오프라인 · 연결되면 \(store.queuedCount)개를 보낼게요", "Offline · \(store.queuedCount) to send when you're back", "オフライン · つながったら\(store.queuedCount)件を送ります", "离线 · 连接后将发送 \(store.queuedCount) 项")
                 : tr("오프라인 · 마지막으로 받은 화면이에요", "Offline · showing the last synced board", "オフライン · 最後に受け取った画面です", "离线 · 显示的是最后同步的看板"))
                .font(.tl(12, .medium))
        }
        .foregroundStyle(tk.warning)
        .padding(.horizontal, 12).frame(height: 28)
        .background(tk.warningSoft, in: Capsule())
        .padding(.top, 4)
        .transition(.opacity)
    }

    /// 첫 진입과 "다시 시도"가 같은 순서를 탄다 — 읽기만 다시 하면 페이지도 실시간도 안 잡힌다.
    private func start() async {
        // 캐시로 이미 그리고 있으면 첫 칩부터 켜 둔다 — 서버 응답을 기다리는 동안 선택 표시가 비어 있었다
        if page == nil, store.phase == .ready { page = store.members.first?.userId }
        await store.load()
        guard store.phase == .ready else { return }
        if page == nil { page = store.members.first?.userId }
        await store.startRealtime()
    }

    /// 멤버 칩 — 사람이 많을수록 미는 것보다 한 번 누르는 쪽이 빠르다(웹 「멤버 칩은 늘 띄운다」).
    /// 다른 사람 칩은 꾹 눌러 옮길 수 있다 — 내 칩은 늘 맨 앞이라 움직이지도, 그 앞으로 넘어가지도 않는다.
    private var chips: some View {
        let shown = chipReorder.arrange(store.members, id: \.userId)
        return ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(shown) { m in
                        MemberChip(
                            member: m,
                            isMe: m.userId == store.userId,
                            active: page == m.userId,
                            remaining: store.column(for: m.userId).open.count
                        ) {
                            Motion.run(.snappy(duration: 0.3), reduce: reduce) { page = m.userId }
                        }
                        .modifier(ReorderHandle(
                            id: m.userId, enabled: m.userId != store.userId,
                            space: "chips", state: $chipReorder,
                            order: { shown.map(\.userId) },
                            canSwap: { $0 != store.userId },
                            onCommit: { _, ids in store.reorderMembers(ids.filter { $0 != store.userId }) }
                        ))
                        .id(m.userId)
                    }
                }
                .animation(reduce ? nil : Motion.quick, value: shown.map(\.userId))
                .coordinateSpace(.named("chips"))
                .padding(.horizontal, 12)
            }
            .scrollDisabled(chipReorder.dragging != nil)
            .onChange(of: page) { _, id in
                Motion.run(.snappy(duration: 0.3), reduce: reduce) { proxy.scrollTo(id, anchor: .center) }
            }
        }
        .frame(height: 56)
    }

    private var pager: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 0) {
                ForEach(store.members) { m in
                    MemberColumnView(
                        store: store,
                        member: m,
                        onHandoff: { handoffTodo = $0 },
                        onGive: { givingTodo = $0 }
                    )
                    .containerRelativeFrame(.horizontal)
                    .id(m.userId)
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $page)
        .ignoresSafeArea(edges: .bottom)
        // 다른 사람으로 넘어가면 펼친 카드를 접는다
        .onChange(of: page) { _, _ in store.openTodoId = nil }
    }

    /// 토스트 — 웹 sonner 자리. 시맨틱 토큰으로 칠한다(richColors의 흰 박스는 어두운 테마에서 튄다).
    @ViewBuilder private var banner: some View {
        if let b = store.banner {
            // 검정 알약 — 탭바 바로 위, 엄지가 있는 자리라 「실행취소」를 누르러 손을 옮길 필요가 없다(웹 sonner와 같다)
            HStack(spacing: 10) {
                Text(b.message).font(.tl(14, .medium)).foregroundStyle(tk.accentInk).lineLimit(2)
                if let undo = b.undo {
                    Button(tr("실행취소", "Undo", "元に戻す", "撤销")) { undo() }
                        .font(.tl(13, .semibold)).foregroundStyle(tk.accent)
                        .padding(.horizontal, 12).frame(height: 32)
                        .background(tk.accentInk, in: Capsule())
                        .buttonStyle(PressScale(scale: 0.95))
                }
            }
            .padding(.leading, 18).padding(.trailing, b.undo == nil ? 18 : 6)
            .frame(minHeight: 44)
            .background(tk.accent, in: Capsule())
            .shadow(color: .black.opacity(tk.isDark ? 0 : 0.12), radius: 16, y: 8)
            .padding(.horizontal, 16)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .task(id: b.id) {
                // 지우기 실행취소는 웹과 같이 7초
                try? await Task.sleep(for: .seconds(b.undo == nil ? 3 : 7))
                if store.banner?.id == b.id { Motion.run(Motion.quick, reduce: reduce) { store.banner = nil } }
            }
        }
    }
}

/// 웹 `MemberChip` — h-40 알약, 고른 칩만 surface + 진한 테두리, 남은 개수 뱃지.
private struct MemberChip: View {
    @Environment(\.tokens) private var tk
    let member: MemberSummary
    let isMe: Bool
    let active: Bool
    let remaining: Int
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 6) {
                AvatarView(member: member, size: 24)
                Text(isMe ? tr("나", "Me", "自分", "我") : member.displayName).font(.tl(13, .medium)).lineLimit(1).frame(maxWidth: 80)
                if remaining > 0 {
                    // 글자를 키우면 두 자리 수가 "1/3"처럼 두 줄로 쪼개진다 — 한 줄로 고정하고 판이 늘어나게 둔다
                    Text("\(remaining)").font(.tl(11, .bold)).monospacedDigit()
                        .lineLimit(1).fixedSize()
                        .foregroundStyle(active ? tk.accentInk : tk.inkSecondary)
                        .frame(minWidth: 18, minHeight: 18)
                        .padding(.horizontal, 2)
                        .background(active ? tk.accent : tk.hairline, in: Capsule())
                }
            }
            .foregroundStyle(active ? tk.ink : tk.inkMuted)
            .padding(.leading, 4)
            .padding(.trailing, 10)
            .frame(height: 40)
            .background(active ? tk.surface : tk.canvasSoft, in: Capsule())
            .overlay(Capsule().strokeBorder(active ? tk.hairlineStrong : .clear, lineWidth: 1))
        }
        .buttonStyle(PressScale(scale: 0.97))
    }
}

/// 하단 탭바 — 알약 하나만 뜨고 그 좌우로는 화면이 그대로 보인다.
/// 활성 판은 칸마다 그리지 않고 **하나를 옮긴다**(웹 layoutId → matchedGeometryEffect).
/// 프로필 칸에는 판이 붙지 않는다 — 패널이 아니라 시트를 연다.
private struct TabBar: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Namespace private var ns
    let pane: AppPane
    let onSelect: (AppPane) -> Void
    let me: MemberSummary?
    let showCalendar: Bool
    let showLedger: Bool
    let hasInvites: Bool
    let onSearch: () -> Void
    let onProfile: () -> Void

    var body: some View {
        HStack(spacing: 4) {
            item(.board, tr("보드", "Board", "ボード", "看板"), icon: "rectangle.split.2x1")
            if showCalendar { item(.calendar, tr("달력", "Calendar", "カレンダー", "日历"), icon: "calendar") }
            if showLedger { item(.ledger, tr("가계부", "Ledger", "支出", "支出"), icon: "wonsign.circle") }
            Rectangle().fill(tk.hairlineStrong).frame(width: 1, height: 28).padding(.horizontal, 2)
            // 검색도 프로필처럼 **시트를 연다** — 그래서 구분선 오른쪽, 프로필 옆이다. 활성 판도 붙지 않는다
            Button(action: onSearch) {
                VStack(spacing: 2) {
                    Image(systemName: "magnifyingglass").font(.system(size: 19)).frame(height: 22)
                    Text(tr("검색", "Search", "検索", "搜索")).font(.tl(10, .medium))
                }
                .foregroundStyle(tk.inkMuted)
                .frame(width: 64)
                .padding(.vertical, 6)
            }
            .buttonStyle(PressScale(scale: 0.92))
            .accessibilityLabel(tr("검색", "Search", "検索", "搜索"))
            Button(action: onProfile) {
                VStack(spacing: 2) {
                    AvatarView(member: me, size: 24).frame(height: 22)
                        // 대기 중인 초대 — 숫자 배지 대신 작은 빨간 점. 버튼이 아니라 사진 가장자리에 붙인다
                        .overlay(alignment: .topTrailing) {
                            if hasInvites {
                                Circle().fill(tk.danger).frame(width: 10, height: 10)
                                    .overlay(Circle().strokeBorder(tk.canvas, lineWidth: 2))
                                    .offset(x: 2, y: -1)
                            }
                        }
                    Text(tr("메뉴", "Menu", "メニュー", "菜单")).font(.tl(10, .medium))
                }
                .foregroundStyle(tk.inkMuted)
                .frame(width: 64)
                .padding(.vertical, 6)
            }
            .buttonStyle(PressScale(scale: 0.95))
            .accessibilityLabel(hasInvites ? tr("메뉴 · 받은 초대 있음", "Menu · pending invites", "メニュー · 届いた招待あり", "菜单 · 有待处理的邀请") : tr("메뉴", "Menu", "メニュー", "菜单"))
        }
        .padding(6)
        .background(.ultraThinMaterial, in: Capsule())
        .background(tk.glassBg, in: Capsule())
        .overlay(Capsule().strokeBorder(tk.glassBorder, lineWidth: 1))
        .shadow(color: .black.opacity(0.08), radius: 12, y: 8)
        .padding(.bottom, 12)
    }

    private func item(_ key: AppPane, _ label: String, icon: String) -> some View {
        let on = pane == key
        return Button {
            onSelect(key)
        } label: {
            VStack(spacing: 2) {
                Image(systemName: icon).font(.system(size: 19)).frame(height: 22)
                Text(label).font(.tl(10, on ? .semibold : .medium))
            }
            .foregroundStyle(on ? tk.ink : tk.inkMuted)
            .frame(width: 64)
            .padding(.vertical, 6)
            .background {
                if on {
                    Capsule().fill(tk.accentSoft).matchedGeometryEffect(id: "tabbar-active", in: ns)
                }
            }
        }
        .buttonStyle(PressScale(scale: 0.92))
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// 보드 스켈레톤 — 실제 컬럼과 같은 자리·크기라 데이터가 와도 레이아웃이 튀지 않는다.
struct BoardSkeleton: View {
    @Environment(\.tokens) private var tk

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 6) {
                ForEach(0..<3, id: \.self) { _ in Capsule().fill(tk.canvasSoft).frame(width: 84, height: 40) }
                Spacer()
            }
            .padding(.horizontal, 12)
            .frame(height: 56)
            VStack(spacing: 8) {
                ForEach(0..<4, id: \.self) { _ in
                    RoundedRectangle(cornerRadius: 12).fill(tk.surface).frame(height: 48)
                }
                Spacer()
            }
            .padding(12)
            .background(tk.canvasSoft.opacity(0.55), in: RoundedRectangle(cornerRadius: 16))
            .padding(.horizontal, 12)
        }
        .skeletonPulse()
    }
}

enum AppPane: Hashable {
    case board, calendar, ledger

    /// 탭바에 놓인 순서 = 트랙 위 자리
    var order: Int {
        switch self {
        case .board: 0
        case .calendar: 1
        case .ledger: 2
        }
    }
}

extension View {
    /// 패널 하나의 자리 — 보고 있는 패널 기준으로 왼쪽·오른쪽 화면 밖에 세워 둔다(웹 ViewPager의 translateX).
    /// 언마운트하지 않으니 스크롤 위치·적다 만 글이 남는다. 손가락과 VoiceOver는 안 보이는 패널에
    /// 닿지 않게 막는다(웹 `inert`). 모션 줄이기면 밀지 않고 겹쳐 둔 채 투명도만 바꾼다.
    func paneSlot(_ me: AppPane, current: AppPane, width: CGFloat, reduce: Bool) -> some View {
        let visible = me == current
        return offset(x: reduce ? 0 : CGFloat(me.order - current.order) * width)
            .opacity(reduce && !visible ? 0 : 1)
            .allowsHitTesting(visible)
            .accessibilityHidden(!visible)
    }
}


extension BoardView {
    /// 패널을 처음 열 때 쓸 저장소를 만들고 트랙에 올린다(애니메이션 없이 — 화면 밖 제자리에 선다)
    func prepare(_ next: AppPane) {
        guard !mounted.contains(next) else { return }
        var t = Transaction()
        t.disablesAnimations = true
        withTransaction(t) {
            if next == .calendar && calendar == nil {
                calendar = CalendarStore(orgId: org.id) { [store] b in store.banner = b }
            }
            if next == .ledger && ledger == nil {
                ledger = LedgerStore(orgId: org.id) { [store] b in store.banner = b }
            }
            mounted.insert(next)
        }
    }

    /// 탭바에서 패널 고르기.
    ///
    /// 예전엔 `pane`을 먼저 바꾸고 `onChange`에서 패널을 마운트했다 — 미는 도중에 달력·가계부 전체를
    /// 새로 만들고(+ `.move` 전환까지 겹쳐) 첫 프레임들이 끊겼다. 지금은 처음 여는 패널이면 **먼저 화면 밖에
    /// 세워 두고 한 프레임 뒤에** 민다. 이미 있는 패널은 위치만 바뀌므로 바로 민다.
    func show(_ next: AppPane) {
        guard next != pane else { return }
        let fresh = !mounted.contains(next)
        prepare(next)
        guard fresh else {
            Motion.run(Motion.tabSpring, reduce: reduce) { pane = next }
            return
        }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(32))
            Motion.run(Motion.tabSpring, reduce: reduce) { pane = next }
        }
    }

    /// 알림을 눌러 열렸을 때 — 일정이면 달력, 초대면 메뉴, 나머지는 보드
    func openFromPush(_ route: Push.Route?) {
        guard let route, route.orgId == nil || route.orgId == org.id || route.kind == "invited" else { return }
        _ = Push.shared.consume()
        switch route.kind {
        case "eventNew", "eventChanged": pane = store.showCalendar ? .calendar : .board
        case "invited": menuOpen = true
        default: pane = .board
        }
    }
}
