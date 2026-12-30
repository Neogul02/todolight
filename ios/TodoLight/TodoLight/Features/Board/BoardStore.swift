import Foundation
import Observation
import SwiftUI
import Supabase
import TodoLightKit
import WidgetKit

/// 한 조직의 보드 상태와 모든 쓰기 — 웹 `useOrgBoard` + `useTodoMutations`를 합친 자리.
///
/// 규칙은 웹과 같다(CLAUDE.md 「할 일 쓰기 동작」):
/// - 추가·체크·삭제·대신 처리·넘기기는 **낙관적으로** 먼저 그리고, 실패하면 되돌리고 알린다.
/// - 추가할 행 id는 **여기서 정한다** — 실시간 INSERT가 같은 행으로 합쳐져 카드가 둘이 되지 않는다.
/// - 요청이 날아다니는 행은 실시간 병합에서 건너뛴다(`pending`). 커밋 전 값이 낙관적 값을 덮는다.
/// - 끝나면 400ms 모아 한 번 재조회해 서버 상태로 수렴한다.
@MainActor
@Observable
final class BoardStore {
    enum Phase: Equatable { case loading, ready, failed(String) }

    let orgId: String
    /// 위젯 머리에 적는다
    let orgName: String
    let userId: String

    private(set) var phase: Phase = .loading
    private(set) var members: [MemberSummary] = []
    private(set) var todos: [Todo] = []
    private(set) var doneTotals: [String: Int] = [:]
    /// 서버 총수를 받은 순간 손에 든 완료 개수 — 그 뒤 체크·풀기만큼 총수를 바로 따라 움직이게 한다
    @ObservationIgnored private var doneLoadedAtTotals: [String: Int] = [:]
    private(set) var showDone = true
    /// 사람 id → 자주 하는 일(`todos/frequent`). 추가 칸의 추천 칩이 읽는다
    private(set) var frequent: [String: [FrequentTodo]] = [:]
    @ObservationIgnored private var frequentLoadedAt: Date?
    /// `profiles.theme` — 앱 루트의 ThemeStore가 이 값을 따라간다
    private(set) var themePreference: String?
    /// `profiles.locale` — 웹에서 바꾼 언어를 앱이 따라간다
    private(set) var localePreference: String?
    /// 서버에 닿지 못하고 있다 — 화면은 마지막 상태(기기 캐시)와 쌓아 둔 쓰기로 그린다
    private(set) var offline = false
    /// 연결을 기다리는 쓰기 수(화면에 "N개 보낼 준비" 같은 안내를 띄우는 데 쓴다)
    var queuedCount: Int { queue.count }
    /// 카드 펼침은 보드 전체에서 하나뿐이다
    var openTodoId: String? {
        // 펼친 카드는 곧 "보는 중" — 같은 조직 사람들 화면에 테두리로 뜬다(웹 BoardClient의 openTodoId 이펙트)
        didSet { presence.setFocused(openTodoId) }
    }
    /// 보는 중 · 입력 중 표시(`presence-{orgId}`)
    let presence: PresenceStore
    /// 화면 아래에 띄울 알림(에러·실행취소)
    var banner: Banner?
    /// 저장에 실패한 대신 처리·넘기기 메모(할 일 id → 글). 시트는 먼저 닫히므로 여기 맡겨 두고,
    /// 같은 할 일의 시트를 다시 열면 채워 준다(웹 `lib/unsent-notes.ts`)
    @ObservationIgnored private(set) var unsentHandoffNotes: [String: String] = [:]
    @ObservationIgnored private(set) var unsentGiveNotes: [String: String] = [:]
    /// 방금 체크한 할 일 — 잠깐(`settleDelay`) 제자리에 둔다. 바로 완료 구역으로 미끄러지면
    /// 체크가 그려지고 튀는 순간을 손끝 아래가 아니라 컬럼 저 아래에서 하게 된다.
    private(set) var settling: Set<String> = []
    static let settleDelay: Duration = .milliseconds(450)

    struct Banner: Identifiable {
        let id = UUID()
        let message: String
        var undo: (@MainActor () -> Void)?
    }

    /// 행 id → 날아다니는 요청 수. **Set이면 안 된다** — 체크를 연달아 누르면 먼저 끝난 요청이
    /// 표시를 지워, 아직 날아다니는 두 번째 요청의 낙관적 값을 실시간 행이 덮는다(웹 `pending-todos.ts`).
    @ObservationIgnored private var pending: [String: Int] = [:]
    /// 쓰기가 시작될 때마다 올린다. 그보다 먼저 출발한 `load()`의 결과는 낙관적 값을 덮으므로 버린다
    /// — 웹 `onMutate`가 `cancelQueries`를 먼저 기다리는 것과 같은 일.
    @ObservationIgnored private var writeGeneration = 0
    @ObservationIgnored private var resyncTask: Task<Void, Never>?
    @ObservationIgnored private var channel: RealtimeChannelV2?
    @ObservationIgnored private var listeners: [Task<Void, Never>] = []
    /// 연결이 돌아오면 보낼 쓰기 — 기기에 저장해 앱을 껐다 켜도 남는다
    private var queue: [PendingWrite] = [] {
        didSet { OfflineCache.save(queue, as: "queue-\(orgId)") }
    }
    @ObservationIgnored private var flushing = false
    /// 내가 정한 다른 사람 순서 — 저장하는 사이 시작한 load가 옛 값(profile)으로 덮지 않게 여기를 진실로 둔다
    @ObservationIgnored private var savedMemberOrder: [String] = []
    @ObservationIgnored private var memberOrderGeneration = 0
    /// 날아가는 중인 칩 순서 저장 — 그동안 읽은 프로필은 아직 옛 순서다
    @ObservationIgnored private var memberOrderSaving = 0
    /// 순서를 마지막으로 바꾼 시각 — 조직 화면의 더 옛 소식이 칩에서 옮긴 순서를 덮지 못하게
    @ObservationIgnored private var memberOrderChangedAt = Date.distantPast
    @ObservationIgnored private var presenceStart: Task<Void, Never>?
    /// 정리 중인 채널 — 같은 이름(board-·presence-{orgId})의 새 채널은 이게 끝난 뒤에 연다.
    /// SDK가 채널을 이름으로 들고 있어서, 겹치면 옛 채널을 걷는 순간 새 구독까지 같이 걷힌다.
    @ObservationIgnored private var stopping: Task<Void, Never>?

    private var api: APIClient { Backend.shared.api }

    init(orgId: String, orgName: String, userId: String) {
        self.orgId = orgId
        self.orgName = orgName
        self.userId = userId
        presence = PresenceStore(orgId: orgId, userId: userId)
        // 마지막으로 본 보드를 먼저 그린다 — 서버 응답은 그 위에 덮는다
        if let snap = OfflineCache.load(BoardSnapshot.self, key: "board-\(orgId)") {
            todos = snap.todos
            doneTotals = snap.doneTotals
            doneLoadedAtTotals = Self.doneCounts(todos)
            members = snap.members
            // 첫 load 전에 칩을 옮겼다 실패해도 이름순이 아니라 지금 보이던 순서로 되돌아가게
            savedMemberOrder = snap.members.map(\.userId).filter { $0 != userId }
            showDone = snap.showDone
            phase = .ready
        }
        queue = OfflineCache.load([PendingWrite].self, key: "queue-\(orgId)") ?? []
    }

    private func saveSnapshot() {
        OfflineCache.save(
            BoardSnapshot(todos: todos, doneTotals: doneTotals, members: members, showDone: showDone),
            as: "board-\(orgId)"
        )
        publishWidget()
    }

    /// 잠금화면·홈 위젯이 읽을 내 할 일 — 지금 보고 있는 조직 기준. 바뀌었을 때만 다시 그리게 한다
    /// (앱이 앞에 있을 때의 갱신은 위젯 예산을 쓰지 않지만, 같은 그림을 다시 그릴 이유도 없다).
    private func publishWidget() {
        let snapshot = WidgetSnapshot.make(orgName: orgName, todos: todos, userId: userId, lang: AppLang.current.rawValue)
        if SharedStore.save(snapshot) {
            WidgetCenter.shared.reloadAllTimelines()
            // 잠금화면 라이브 액티비티도 같은 스냅숏으로(켜 둔 게 없으면 아무 일도 안 한다)
            Task { await MyTodosActivity.sync(snapshot) }
        }
    }

    /// 쌓아 둔 쓰기를 순서대로 보낸다. 다시 닿지 못하면 멈추고(다음 기회에), 서버가 거절한 것은 버리고 알린다.
    func flush() async {
        guard !queue.isEmpty, !flushing else { return }
        flushing = true
        defer { flushing = false }
        while let next = queue.first {
            do {
                try await next.send(api)
                queue.removeFirst()
            } catch where APIError.isOffline(error) {
                offline = true
                return
            } catch {
                // 그 사이 남이 지웠거나 권한이 바뀌었다 — 다시 보내도 같은 답이라 버린다
                queue.removeFirst()
                banner = Banner(message: Self.message(error))
            }
        }
    }

    var me: MemberSummary? { members.first { $0.userId == userId } }
    func member(_ id: String?) -> MemberSummary? { members.first { $0.userId == id } }

    /// 내 설정에서 바꾼 사진·이름을 서버 읽기를 기다리지 않고 보드에 바로 — 칩·컬럼·탭바·내 메모가 다 이 값을 본다
    func applyMyProfile(_ change: MyProfileChange.Change) {
        guard let i = members.firstIndex(where: { $0.userId == userId }) else { return }
        let old = members[i]
        guard old.displayName != change.displayName || old.avatarUrl != change.avatarUrl else { return }
        members[i] = MemberSummary(userId: old.userId, role: old.role, displayName: change.displayName,
                                   avatarColor: old.avatarColor, avatarUrl: change.avatarUrl, email: old.email)
        for t in todos.indices where todos[t].notes?.contains(where: { $0.authorId == userId }) == true {
            todos[t].notes = todos[t].notes?.map { n in
                guard n.authorId == userId else { return n }
                return TodoNote(id: n.id, todoId: n.todoId, authorId: n.authorId, content: n.content, createdAt: n.createdAt,
                                authorName: change.displayName, authorColor: n.authorColor, authorAvatarUrl: change.avatarUrl)
            }
        }
        saveSnapshot()
    }
    var isManager: Bool { me?.role == .owner || me?.role == .admin }

    /// 이 사람 컬럼에 놓일 할 일. 같이하기로 참여한 남의 할 일도 내 컬럼에 함께 뜬다(웹과 같다).
    /// 컬럼 머리의 "완료 N" — 서버 총수(안 실려 온 옛 완료 포함)에 그 뒤 손으로 바꾼 만큼을 더한다.
    /// 서버 총수만 보면 체크를 푼 직후 다음 재조회까지 1초쯤 옛 숫자가 남았다
    func doneTotal(for userId: String) -> Int {
        let now = todos.reduce(0) { $0 + ($1.ownerId == userId && $1.status == .done ? 1 : 0) }
        let base = doneTotals[userId] ?? 0
        return max(now, base + now - (doneLoadedAtTotals[userId] ?? now))
    }

    private static func doneCounts(_ todos: [Todo]) -> [String: Int] {
        todos.reduce(into: [:]) { if $1.status == .done { $0[$1.ownerId, default: 0] += 1 } }
    }

    func column(for memberId: String) -> (open: [Todo], done: [Todo]) {
        let list = todos.filter { $0.ownerId == memberId || $0.participants.contains(memberId) }
        guard !settling.isEmpty else { return BoardRules.split(list) }
        // 방금 끝낸 건 미완료 자리에 그대로 세운다(정렬도 미완료 규칙으로) — 카드 자체는 완료 상태 그대로
        let split = BoardRules.split(list.map { t in
            var t = t
            if settling.contains(t.id) && t.status == .done { t.status = .todo }
            return t
        })
        let real = Dictionary(list.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        return (split.open.map { real[$0.id] ?? $0 }, split.done)
    }

    /// 남이 대신 끝냈는데 내가 아직 못 본 **내** 할 일 — 내 컬럼 맨 위(미완료보다 위)에 고정한다.
    /// 푸시를 놓치면 완료 구역에 묻혀 해결된 줄도 모른다. 남의 컬럼에서는 여느 완료 카드다.
    func awaitingAck(in done: [Todo]) -> [Todo] {
        done.filter { $0.ownerId == userId && $0.isAwaitingOwner }
    }

    /// 주인 · 만든 사람 · 방장/관리자 — 서버 `canManageTodo`와 같은 규칙
    func canManage(_ todo: Todo) -> Bool {
        todo.ownerId == userId || todo.createdBy == userId || isManager
    }

    // MARK: - 읽기

    /// 자주 하는 일 — 90일치 집계라 몇 분 늦어도 티가 안 난다(웹 staleTime 5분과 같다).
    /// 보드 읽기를 붙잡지 않게 따로 돈다. 실패하면 추천이 안 뜰 뿐이다.
    private func loadFrequentIfStale() {
        if let at = frequentLoadedAt, Date().timeIntervalSince(at) < 5 * 60 { return }
        frequentLoadedAt = Date()
        let api = api, orgId = orgId
        Task { [weak self] in
            do {
                let map = try await api.fetchFrequentTodos(orgId: orgId)
                self?.frequent = map
            } catch {
                // 다음 기회에 다시 — 서버가 아직 이 엔드포인트를 모를 수도 있다
                self?.frequentLoadedAt = nil
            }
        }
    }

    /// 할 일 검색 — 보드 캐시가 아니라 서버에 묻는다(보드는 완료를 최근 20개만 갖고 있다)
    func search(query: String, ownerId: String?) async throws -> [TodoSearchHit] {
        try await api.searchTodos(orgId: orgId, query: query, ownerId: ownerId)
    }

    func load() async {
        let loadStartedAt = Date()
        loadFrequentIfStale()
        await flush()
        let startedAt = writeGeneration
        let orderStartedAt = memberOrderGeneration
        do {
            let (b, m, p): (BoardPayload, [MemberSummary], Profile)
            // 앱을 열고 처음 한 번은 조직 목록과 같은 요청 하나로 받는다(LaunchBootstrap)
            if let first = await LaunchBootstrap.shared.takeBoard(orgId: orgId),
               let board = first.board, let members = first.members {
                (b, m, p) = (board, members, first.profile)
            } else {
                async let board = api.fetchBoard(orgId: orgId)
                async let list = api.fetchMembers(orgId: orgId)
                async let profile = api.fetchMyProfile()
                (b, m, p) = try await (board, list, profile)
            }
            // 출발한 뒤 쓰기가 있었거나 아직 날아다니면 목록은 낡았다 — 그 쓰기가 끝날 때 다시 읽는다
            // 아직 못 보낸 쓰기가 있으면 서버 목록은 그걸 모른다 — 덮으면 오프라인에서 한 체크가 풀린다
            if writeGeneration == startedAt && pending.isEmpty && queue.isEmpty {
                todos = b.todos
                doneTotals = b.doneTotals
                doneLoadedAtTotals = Self.doneCounts(todos)
            }
            showDone = p.showDone
            themePreference = p.theme
            localePreference = p.locale
            // 출발한 뒤 칩 순서를 바꿨으면 이 프로필은 그걸 모른다
            if memberOrderGeneration == orderStartedAt && memberOrderSaving == 0 { savedMemberOrder = p.memberOrder[orgId] ?? [] }
            members = Self.order(m, me: userId, saved: savedMemberOrder)
            if let change = MemberOrderChange.shared.latest, change.at > loadStartedAt { applyMemberOrder(change) }
            // 출발한 뒤 내 설정에서 사진·이름을 바꿨으면 이 목록은 그걸 모른다
            if let change = MyProfileChange.shared.latest, change.at > loadStartedAt { applyMyProfile(change) }
            phase = .ready
            offline = false
            saveSnapshot()
        } catch {
            if APIError.isOffline(error) { offline = true }
            // 캐시로 이미 그리고 있으면 그대로 둔다 — 오프라인에서 빈 화면·에러보다 마지막 상태가 낫다
            if phase != .ready { phase = .failed(Self.message(error)) }
        }
    }

    /// 내 컬럼이 항상 첫 번째, 그다음은 내가 정해 둔 순서(`profiles.member_order`),
    /// 그 목록에 없는(새로 들어온) 사람은 이름순으로 끝에 — 웹 BoardClient의 orderedMembers와 같다.
    static func order(_ members: [MemberSummary], me: String, saved: [String]) -> [MemberSummary] {
        let others = members.filter { $0.userId != me }
        let byId = Dictionary(uniqueKeysWithValues: others.map { ($0.userId, $0) })
        let inSaved = saved.compactMap { byId[$0] }
        let savedIds = Set(inSaved.map(\.userId))
        let rest = others.filter { !savedIds.contains($0.userId) }
            // 웹 localeCompare(앱 언어)와 같게 — 기기 언어로 정렬하면 한글·영문이 섞일 때 웹과 갈린다
            .sorted { $0.displayName.compare($1.displayName, locale: Locale(identifier: AppLang.current.rawValue)) == .orderedAscending }
        return members.filter { $0.userId == me } + inSaved + rest
    }

    /// 조직 화면에서 바꾼 순서
    func applyMemberOrder(_ change: MemberOrderChange.Change) {
        guard change.orgId == orgId, change.at >= memberOrderChangedAt else { return }
        memberOrderChangedAt = change.at
        savedMemberOrder = change.order
        members = Self.order(members, me: userId, saved: change.order)
    }

    /// 멤버 칩 순서 — 나는 늘 맨 앞이라 다른 사람들 순서만 저장한다(웹 updateMemberOrder).
    /// 칩과 컬럼이 같은 `members`를 보므로 컬럼 순서도 같이 바뀐다. 실패하면 되돌린다.
    func reorderMembers(_ others: [String]) {
        let before = savedMemberOrder
        memberOrderGeneration += 1
        memberOrderChangedAt = Date()
        savedMemberOrder = others
        members = Self.order(members, me: userId, saved: others)
        let api = api, orgId = orgId
        memberOrderSaving += 1
        Task {
            defer { memberOrderSaving -= 1 }
            do {
                try await api.updateMemberOrder(orgId: orgId, orderedUserIds: others)
                // 저장하는 사이 출발한 load는 옛 member_order를 읽었다 — 세대를 올려 그 응답도 거른다
                memberOrderGeneration += 1
                saveSnapshot()
            } catch {
                // 그 사이 또 옮겼으면(그쪽이 최신) 옛 실패로 되돌리지 않는다
                guard savedMemberOrder == others else { return }
                // 스냅숏 통째가 아니라 순서만 되돌린다 — 그 사이 load가 받은 새 멤버를 지우지 않게
                memberOrderGeneration += 1
                savedMemberOrder = before
                members = Self.order(members, me: userId, saved: before)
                banner = Banner(message: Self.message(error))
            }
        }
    }

    private func resyncSoon() {
        resyncTask?.cancel()
        resyncTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return }
            await self?.load()
        }
    }

    // MARK: - 실시간

    /// `board-{orgId}` 채널. 웹소켓 인증은 supabase-swift가 세션 토큰으로 맞춰 준다 —
    /// 토큰 없이 붙으면 RLS(`is_org_member`)에 막혀 아무 행도 안 온다(웹 P0-1과 같은 함정).
    func startRealtime() async {
        await stopping?.value
        guard channel == nil else { return }
        presenceStart = Task { await presence.start() }
        let supabase = Backend.shared.supabase
        let channel = supabase.channel("board-\(orgId)")
        let todoChanges = channel.postgresChange(AnyAction.self, table: "todos", filter: .eq("org_id", value: orgId))
        let noteChanges = channel.postgresChange(AnyAction.self, table: "todo_notes")
        let joinChanges = channel.postgresChange(AnyAction.self, table: "todo_participants", filter: .eq("org_id", value: orgId))
        self.channel = channel

        listeners = [
            Task { [weak self] in
                for await action in todoChanges { self?.apply(action) }
            },
            // 메모는 작성자 조인, 참여자는 participant_ids가 필요해서 다시 읽는다
            Task { [weak self] in
                for await _ in noteChanges { self?.resyncSoon() }
            },
            Task { [weak self] in
                for await _ in joinChanges { self?.resyncSoon() }
            },
        ]
        do {
            try await channel.subscribeWithError()
        } catch {
            // 조용히 죽은 채로 두지 않는다 — 웹에서 실시간이 몰래 끊겨 있던 일이 있었다(CLAUDE.md 「실시간」).
            // 채널을 비워 다음 진입에서 다시 붙게 하고, 놓친 변경은 한 번 읽어 맞춘다.
            // 그 사이 stop → 새 start가 지나갔으면 새 채널은 살려 둔다
            guard self.channel === channel else { return }
            await stopRealtime()
            resyncSoon()
        }
    }

    /// await 전에 상태부터 비운다 — 기다리는 사이 화면이 돌아와 startRealtime이 돌면
    /// `channel == nil`이어야 새로 붙는다(아니면 그냥 돌아가고, 이어서 이쪽이 채널을 지워 둘 다 끊긴다)
    func stopRealtime() async {
        let old = channel
        channel = nil
        presenceStart?.cancel()
        presenceStart = nil
        listeners.forEach { $0.cancel() }
        listeners = []
        let presence = presence
        let teardown = Task {
            await presence.stop()
            if let old { await Backend.shared.supabase.removeChannel(old) }
        }
        stopping = teardown
        await teardown.value
        if stopping == teardown { stopping = nil }
    }

    private func apply(_ action: AnyAction) {
        switch action {
        case .delete(let del):
            if case .string(let id)? = del.oldRecord["id"] { todos.removeAll { $0.id == id } }
        case .insert(let ins):
            merge { try ins.decodeRecord(as: Todo.self, decoder: $0) }
        case .update(let upd):
            merge { try upd.decodeRecord(as: Todo.self, decoder: $0) }
        }
    }

    private func merge(_ decode: (JSONDecoder) throws -> Todo) {
        do {
            let row = try decode(TodoLightCoding.makeDecoder())
            guard pending[row.id] == nil else { return }
            todos = BoardRules.merge(todos, row: row)
        } catch {
            // 형식을 못 읽으면 통째로 다시 받는다 — 놓치는 것보다 왕복 한 번이 낫다
            resyncSoon()
        }
    }

    // MARK: - 쓰기

    /// 낙관적으로 바꾸고, 요청이 실패하면 되돌린다.
    /// `queued`를 주면 **닿지 못해서** 실패했을 때 되돌리지 않고 큐에 넣는다(연결되면 보낸다).
    private func mutate(
        _ id: String,
        queued: PendingWrite? = nil,
        optimistic: (inout [Todo]) -> Void,
        request: @escaping @Sendable () async throws -> Void,
        onSuccess: (@MainActor () -> Void)? = nil,
        onFail: (@MainActor () -> Void)? = nil
    ) {
        resyncTask?.cancel()
        writeGeneration += 1
        let snapshot = todos
        optimistic(&todos)
        pending[id, default: 0] += 1
        Task {
            do {
                try await request()
                onSuccess?()
            } catch where queued != nil && APIError.isOffline(error) {
                let firstTime = queue.isEmpty
                queue.append(queued!)
                offline = true
                saveSnapshot()
                if firstTime {
                    banner = Banner(message: tr("오프라인이에요. 연결되면 바로 보낼게요.", "You're offline. We'll send it once you're back online.", "オフラインです。つながったらすぐに送ります。", "当前处于离线状态，连接后会立即发送。"))
                }
            } catch {
                todos = snapshot
                Haptics.shared.play(.error)
                banner = Banner(message: Self.message(error))
                onFail?()
            }
            if let n = pending[id], n > 1 { pending[id] = n - 1 } else { pending[id] = nil }
            resyncSoon()
        }
    }

    private func update(_ id: String, in list: inout [Todo], _ change: (inout Todo) -> Void) {
        if let i = list.firstIndex(where: { $0.id == id }) { change(&list[i]) }
    }

    func create(title: String, ownerId: String, dueDate: String? = nil) {
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let top = todos.filter { $0.ownerId == ownerId }.map(\.position).min() ?? 1
        let todo = Todo(
            id: UUID().uuidString.lowercased(), orgId: orgId, ownerId: ownerId,
            title: trimmed, dueDate: dueDate, position: top - 1, createdBy: userId
        )
        let api = api, orgId = orgId
        Haptics.shared.play(.add)
        mutate(todo.id, queued: .create(id: todo.id, orgId: orgId, title: trimmed, ownerId: ownerId, dueDate: dueDate),
               optimistic: { $0.append(todo) }) {
            _ = try await api.createTodo(orgId: orgId, title: trimmed, ownerId: ownerId, dueDate: dueDate, id: todo.id)
        }
    }

    /// 제목만 고친다 — 바꾼 칸만 보내야 그 사이 실시간으로 들어온 남의 마감 수정을 덮지 않는다.
    func rename(_ todo: Todo, to title: String) {
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed != todo.title else { return }
        let api = api
        mutate(todo.id, queued: .rename(todoId: todo.id, title: trimmed),
               optimistic: { list in update(todo.id, in: &list) { $0.title = trimmed } }) {
            _ = try await api.updateTodo(todoId: todo.id, title: trimmed)
        }
    }

    /// 마감은 고르는 순간 저장한다(웹 동작 줄의 마감 알약과 같다).
    func setDue(_ todo: Todo, _ due: String?) {
        guard due != todo.dueDate else { return }
        let api = api
        mutate(todo.id, queued: .setDue(todoId: todo.id, dueDate: due),
               optimistic: { list in update(todo.id, in: &list) { $0.dueDate = due } }) {
            _ = try await api.updateTodo(todoId: todo.id, dueDate: due.map { .set($0) } ?? .clear)
        }
    }

    /// 내 할 일 체크·되돌리기. 남의 할 일을 끝내는 건 `handOff`(메모 필수)로만 간다.
    func toggle(_ todo: Todo) {
        let done = todo.status != .done
        let next: TodoStatus = done ? .done : .todo
        let api = api, userId = userId
        // 이게 그 컬럼의 마지막 남은 일이면 한 번 더 크게 — 화면엔 숫자를 띄우지 않고 손으로만 알린다
        if done {
            let last = column(for: todo.ownerId).open.allSatisfy { $0.id == todo.id || settling.contains($0.id) }
            Haptics.shared.play(last ? .completeLast : .complete)
            settling.insert(todo.id)
            Task { [weak self] in
                try? await Task.sleep(for: Self.settleDelay)
                withAnimation(Motion.quick) { _ = self?.settling.remove(todo.id) }
            }
        } else {
            settling.remove(todo.id)
            Haptics.shared.play(.uncheck)
        }
        mutate(todo.id, queued: .setStatus(todoId: todo.id, status: next), optimistic: { list in
            update(todo.id, in: &list) {
                $0.status = next
                // 서버와 같은 규칙으로 미리 채워야 "대신 처리" 배지가 깜빡이지 않는다
                $0.handledBy = done ? userId : nil
                $0.completedAt = done ? Date() : nil
                // DB 트리거와 같은 규칙 — 완료가 바뀌면 "주인 확인"도 처음으로
                $0.ownerSeenAt = nil
                $0.ownerSeenKnown = true
            }
        }) {
            _ = try await api.setTodoStatus(todoId: todo.id, status: next)
        }
        if done { CanvasGlow.shared.pulse() }
    }

    /// 남이 끝낸 내 할 일 확인 — 맨 위 고정을 풀고 완료 구역으로 내린다. 체크처럼 누르는 동작이라 낙관적으로.
    func acknowledge(_ todo: Todo) {
        let api = api
        Haptics.shared.play(.acknowledge)
        mutate(todo.id, optimistic: { list in
            update(todo.id, in: &list) {
                $0.ownerSeenAt = Date()
                $0.ownerSeenKnown = true
            }
        }) {
            _ = try await api.acknowledgeTodo(todoId: todo.id)
        }
    }

    func remove(_ todo: Todo) {
        let api = api
        Haptics.shared.play(.delete)
        mutate(todo.id, queued: .delete(todoId: todo.id), optimistic: { $0.removeAll { $0.id == todo.id } }, request: {
            try await api.deleteTodo(todoId: todo.id)
        }, onSuccess: { [weak self] in
            // 소프트 삭제라 확인 창 대신 실행취소를 준다
            self?.banner = Banner(message: tr("할 일을 지웠어요", "To-do deleted", "タスクを削除しました", "已删除待办")) { [weak self] in self?.restore(todo) }
        })
    }

    private func restore(_ todo: Todo) {
        banner = nil
        Haptics.shared.play(.undo)
        Task {
            do { try await api.restoreTodo(todoId: todo.id) } catch { banner = Banner(message: Self.message(error)) }
            await load()
        }
    }

    func handOff(_ todo: Todo, note: String) {
        unsentHandoffNotes[todo.id] = nil
        let api = api, userId = userId
        Haptics.shared.play(.send)
        mutate(todo.id, optimistic: { list in
            update(todo.id, in: &list) {
                $0.status = .done
                $0.handledBy = userId
                $0.completedAt = Date()
                $0.ownerSeenAt = nil
                $0.ownerSeenKnown = true
            }
        }, request: {
            _ = try await api.handleForMember(todoId: todo.id, note: note)
        }, onSuccess: { [weak self] in
            self?.banner = Banner(message: tr("대신 처리했어요", "Handled for them", "代わりに対応しました", "已代为处理"))
        }, onFail: { [weak self] in
            self?.unsentHandoffNotes[todo.id] = note
        })
        CanvasGlow.shared.pulse()
    }

    func give(_ todo: Todo, to member: MemberSummary, note: String?, isUndo: Bool = false) {
        let api = api, userId = userId
        let from = todo.ownerId
        let top = todos.filter { $0.ownerId == member.userId && $0.id != todo.id }.map(\.position).min() ?? 1
        openTodoId = nil
        unsentGiveNotes[todo.id] = nil
        Haptics.shared.play(isUndo ? .undo : .send)
        mutate(todo.id, optimistic: { list in
            update(todo.id, in: &list) {
                $0.ownerId = member.userId
                $0.givenBy = userId
                $0.position = top - 1
                $0.participantIds = $0.participants.filter { $0 != member.userId }
            }
        }, request: {
            _ = try await api.giveTodo(todoId: todo.id, toUserId: member.userId, note: note)
        }, onSuccess: { [weak self] in
            guard let self, !isUndo, let original = self.member(from) else { return }
            var moved = todo
            moved.ownerId = member.userId
            self.banner = Banner(message: tr("\(member.displayName)님에게 넘겼어요", "Handed off to \(member.displayName)", "\(member.displayName)さんに渡しました", "已转交给 \(member.displayName)")) { [weak self] in
                self?.banner = nil
                self?.give(moved, to: original, note: nil, isUndo: true)
            }
        }, onFail: { [weak self] in
            self?.unsentGiveNotes[todo.id] = note
        })
    }

    func addNote(_ todo: Todo, content: String, onFail: @escaping @MainActor () -> Void = {}) {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        /*
          메모도 **먼저 그린다**(웹 useTodoMutations.addNote와 같다). 예전엔 보내고 → 보드 전체를 다시 읽은 뒤에야
          메모가 떠서 1초 가까이 걸렸다. 작성자 이름·사진은 멤버 목록에 이미 있다.
          id는 서버가 정하므로 임시 id로 그렸다가 응답이 오면 진짜 행으로 바꾼다.
        */
        let me = self.me
        let temp = TodoNote(
            id: "pending-\(UUID().uuidString.lowercased())", todoId: todo.id, authorId: userId,
            content: trimmed, createdAt: Date(),
            authorName: me?.displayName, authorColor: me?.avatarColor, authorAvatarUrl: me?.avatarUrl
        )
        resyncTask?.cancel()
        writeGeneration += 1
        update(todo.id, in: &todos) { $0.notes = $0.noteList + [temp] }
        pending[todo.id, default: 0] += 1
        let api = api
        Task {
            do {
                let saved = try await api.addNote(todoId: todo.id, content: trimmed)
                update(todo.id, in: &todos) { $0.notes = $0.notes?.map { $0.id == temp.id ? saved : $0 } }
            } catch {
                update(todo.id, in: &todos) { $0.notes = $0.notes?.filter { $0.id != temp.id } }
                banner = Banner(message: Self.message(error))
                onFail()
            }
            if let n = pending[todo.id], n > 1 { pending[todo.id] = n - 1 } else { pending[todo.id] = nil }
            resyncSoon()
        }
    }

    /// 내 메모 고치기 — 작성자·아바타는 그대로라 낙관적으로 바꾼다(웹 editNote)
    func editNote(_ todo: Todo, noteId: String, content: String) {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let api = api
        mutate(todo.id, optimistic: { list in
            update(todo.id, in: &list) { t in
                t.notes = t.notes?.map { n in
                    var n = n
                    if n.id == noteId { n.content = trimmed }
                    return n
                }
            }
        }) {
            _ = try await api.updateNote(noteId: noteId, content: trimmed)
        }
    }

    /// 내 메모 지우기 — **하드 삭제**라 되살릴 수 없다. 짧은 메모 한 줄이라 할 일과 달리 실행취소 없이 바로(웹과 같다)
    func deleteNote(_ todo: Todo, noteId: String) {
        let api = api
        mutate(todo.id, optimistic: { list in
            update(todo.id, in: &list) { $0.notes = $0.notes?.filter { $0.id != noteId } }
        }) {
            try await api.deleteNote(noteId: noteId)
        }
    }

    /// 순서 바꾸기 — 새 position만 보낸다(계산은 BoardRules.reorderedPosition). 다시 보내도 같은 값이라
    /// 오프라인 큐에 넣지 않아도 되지만, 순서는 금방 다시 바뀌는 값이라 실패하면 그냥 되돌린다.
    func reorder(_ todoId: String, to position: Double) {
        let api = api
        mutate(todoId, optimistic: { list in update(todoId, in: &list) { $0.position = position } }) {
            _ = try await api.reorderTodo(todoId: todoId, position: position)
        }
    }

    func setJoined(_ todo: Todo, _ join: Bool) {
        let api = api, userId = userId
        mutate(todo.id, optimistic: { list in
            update(todo.id, in: &list) {
                $0.participantIds = join ? $0.participants + [userId] : $0.participants.filter { $0 != userId }
            }
        }) {
            if join { try await api.joinTodo(todoId: todo.id) } else { try await api.leaveTodo(todoId: todo.id) }
        }
    }

    /// 서버가 준 해요체 문구는 그대로, 나머지는 사람이 읽을 말로.
    static func message(_ error: any Error) -> String {
        switch error {
        case APIError.server(let text): text
        case APIError.unauthorized: tr("다시 로그인해 주세요.", "Please sign in again.", "もう一度ログインしてください。", "请重新登录。")
        case APIError.rateLimited: tr("잠시 후에 다시 시도해 주세요.", "Please try again shortly.", "しばらくしてからもう一度お試しください。", "请稍后再试。")
        default: tr("연결이 불안정해요. 잠시 후에 다시 시도해 주세요.", "Connection is unstable. Please try again shortly.", "接続が不安定です。しばらくしてからもう一度お試しください。", "连接不稳定，请稍后再试。")
        }
    }
}
