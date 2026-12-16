import Foundation

// `types/db.ts`와 1:1이다. 저쪽을 고치면 여기도 고친다.

public enum MemberRole: String, Codable, Sendable {
    case owner, admin, member
}

public enum TodoStatus: String, Codable, Sendable {
    case todo, doing, done
}

public enum InviteStatus: String, Codable, Sendable {
    case pending, accepted, declined, revoked
}

public struct Profile: Decodable, Sendable, Identifiable {
    public let id: String
    public let email: String?
    public let displayName: String
    public let avatarColor: String?
    public let avatarUrl: String?
    public let theme: String
    public let locale: String
    public let showDone: Bool
    public let showLedger: Bool
    /// 끄면 탭바에서 달력 칸이 사라진다. 이 필드가 생기기 전 서버 응답도 읽히게 옵셔널(없으면 켬)
    public let showCalendar: Bool?
    /// 앱 푸시 묶음. 옛 서버 응답에도 읽히게 옵셔널(없으면 내 할 일·조직은 켬, 팀원 할 일은 끔)
    public let notifyMyTodos: Bool?
    public let notifyOrg: Bool?
    public let notifyTeamTodos: Bool?
    /// 조직 id → 나를 뺀 팀원 순서. 정한 적 없는 조직은 키 자체가 없다.
    public let memberOrder: [String: [String]]
    public let createdAt: Date
}

public struct Organization: Decodable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let ownerId: String
    public let imageUrl: String?
    public let createdAt: Date
}

/// `orgs/list`가 주는 것 — 조직에 내 역할과 멤버 수가 얹혀 있다.
public struct OrganizationSummary: Codable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let ownerId: String
    public let imageUrl: String?
    public let createdAt: Date
    public let role: MemberRole
    public let memberCount: Int
}

/// 보드 컬럼 하나 = 멤버 한 명.
public struct MemberSummary: Codable, Sendable, Identifiable {
    public let userId: String
    public let role: MemberRole
    public let displayName: String
    public let avatarColor: String?
    public let avatarUrl: String?
    public let email: String?

    public var id: String { userId }

    /// 서버 응답이 아닌 자리(내 설정의 미리보기 아바타 등)에서 같은 모양을 쓰려고
    public init(userId: String, role: MemberRole, displayName: String,
                avatarColor: String?, avatarUrl: String?, email: String?) {
        self.userId = userId
        self.role = role
        self.displayName = displayName
        self.avatarColor = avatarColor
        self.avatarUrl = avatarUrl
        self.email = email
    }
}

public struct OrgInvite: Decodable, Sendable, Identifiable {
    public let id: String
    public let orgId: String
    public let email: String
    public let invitedBy: String
    public let status: InviteStatus
    public let createdAt: Date
    public let respondedAt: Date?
    /// 조인해서 채우는 표시용 — 목록 종류에 따라 없을 수 있다
    public let orgName: String?
    public let inviterName: String?
    /// **이 이메일로 가입한 계정이 있는가.** 이 앱은 초대 메일을 보내지 않으므로,
    /// `false`면 초대한 사람이 직접 알려 줘야 한다 — 화면이 그걸 말해야 한다.
    /// `orgs/myInvites`에는 없는 필드다.
    public let registered: Bool?
}

public struct TodoNote: Codable, Sendable, Identifiable {
    public let id: String
    public let todoId: String
    public let authorId: String
    /// 내 메모를 고치면 화면이 먼저 바꾼다(작성자는 그대로라 낙관적으로 그릴 수 있다)
    public var content: String
    public let createdAt: Date
    public let authorName: String?
    public let authorColor: String?
    public let authorAvatarUrl: String?

    /// 앱이 응답을 기다리지 않고 메모를 먼저 그릴 때(서버 id를 받기 전의 임시 메모)
    public init(id: String, todoId: String, authorId: String, content: String, createdAt: Date,
                authorName: String?, authorColor: String?, authorAvatarUrl: String?) {
        self.id = id
        self.todoId = todoId
        self.authorId = authorId
        self.content = content
        self.createdAt = createdAt
        self.authorName = authorName
        self.authorColor = authorColor
        self.authorAvatarUrl = authorAvatarUrl
    }

    /// 서버 id를 아직 못 받은 메모 — 고치거나 지울 대상이 없다(곧 진짜 행으로 바뀐다)
    public var isPending: Bool { id.hasPrefix("pending-") }
}

/// **Codable**인 이유: 앱이 마지막 보드를 기기에 저장해 오프라인에서도 띄운다(쓰는 쪽은 앱 캐시뿐 — 서버로 보내지 않는다).
/// 서버가 정하는 칸(`id`·`orgId`·`createdBy`·시각)은 `let`, 화면이 낙관적으로 먼저 바꾸는 칸은
/// `var`다 — 앱이 응답을 기다리지 않고 체크·넘기기를 그릴 수 있어야 한다(웹 `useTodoMutations`).
public struct Todo: Codable, Sendable, Identifiable {
    public let id: String
    public let orgId: String
    /// 보드에서 어느 컬럼에 놓일지를 정하는 값. `createdBy`와 다르면 남이 부탁한 할 일이다.
    public var ownerId: String
    public var title: String
    public var status: TodoStatus
    /// `YYYY-MM-DD` 또는 nil. **Date로 바꾸지 말 것** — 기기 시간대에 따라 하루가 밀린다.
    public var dueDate: String?
    public var position: Double
    public let createdBy: String
    /// 마지막으로 넘긴 사람(`todos/give`). `ownerId`와 다르면 "OOO이 넘김" 배지.
    public var givenBy: String?
    /// 남이 대신 처리했으면 그 사람. 본인 처리면 `ownerId`와 같다.
    public var handledBy: String?
    /// 남이 대신 끝낸 걸 주인이 확인한 시각(`todos/acknowledge`). 확인 전에는 주인 컬럼 맨 위에 고정된다.
    /// 완료가 풀리거나 새로 완료되면 DB 트리거가 nil로 되돌린다.
    public var ownerSeenAt: Date?
    /// 응답에 `owner_seen_at` 칸이 **실려 왔는가.** 이 칸이 생기기 전 서버 응답·1.0이 남긴 기기 캐시에는 없다 —
    /// 없는 것을 "아직 안 봄"으로 읽으면 남이 끝낸 옛 카드가 전부 맨 위로 올라온다(웹 `lib/todo-ack.ts`).
    /// JSON의 null과 "칸 없음"은 `decodeIfPresent`로는 구분되지 않아서 따로 든다.
    public var ownerSeenKnown: Bool
    public var completedAt: Date?
    public let createdAt: Date
    public let updatedAt: Date
    /// 소프트 삭제 시각. 목록 조회에는 애초에 안 실려 오지만, 실시간 UPDATE로는 온다.
    public var deletedAt: Date?

    /// 조인해서 채우는 필드들. **상태 변경류 응답에는 안 담긴다** — 그래서 옵셔널이고,
    /// 캐시에 병합할 때 기존 값을 유지해야 한다(웹 `useBoardRealtime`과 같은 규칙).
    public var notes: [TodoNote]?
    public var participantIds: [String]?

    /// 낙관적으로 그릴 새 할 일. id는 **클라이언트가 정해** `createTodo(id:)`에도 같은 값을 넘긴다.
    public init(
        id: String, orgId: String, ownerId: String, title: String, dueDate: String?,
        position: Double, createdBy: String, now: Date = Date()
    ) {
        self.id = id
        self.orgId = orgId
        self.ownerId = ownerId
        self.title = title
        self.status = .todo
        self.dueDate = dueDate
        self.position = position
        self.createdBy = createdBy
        self.givenBy = nil
        self.handledBy = nil
        self.ownerSeenAt = nil
        self.ownerSeenKnown = true
        self.completedAt = nil
        self.createdAt = now
        self.updatedAt = now
        self.deletedAt = nil
        self.notes = []
        self.participantIds = []
    }

    enum CodingKeys: String, CodingKey {
        case id, orgId, ownerId, title, status, dueDate, position, createdBy, givenBy, handledBy
        case ownerSeenAt, completedAt, createdAt, updatedAt, deletedAt, notes, participantIds
    }

    /// 손으로 쓰는 이유는 `ownerSeenKnown` 하나다 — 나머지는 합성된 것과 같다.
    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        orgId = try c.decode(String.self, forKey: .orgId)
        ownerId = try c.decode(String.self, forKey: .ownerId)
        title = try c.decode(String.self, forKey: .title)
        status = try c.decode(TodoStatus.self, forKey: .status)
        dueDate = try c.decodeIfPresent(String.self, forKey: .dueDate)
        position = try c.decode(Double.self, forKey: .position)
        createdBy = try c.decode(String.self, forKey: .createdBy)
        givenBy = try c.decodeIfPresent(String.self, forKey: .givenBy)
        handledBy = try c.decodeIfPresent(String.self, forKey: .handledBy)
        ownerSeenKnown = c.contains(.ownerSeenAt)
        ownerSeenAt = try c.decodeIfPresent(Date.self, forKey: .ownerSeenAt)
        completedAt = try c.decodeIfPresent(Date.self, forKey: .completedAt)
        createdAt = try c.decode(Date.self, forKey: .createdAt)
        updatedAt = try c.decode(Date.self, forKey: .updatedAt)
        deletedAt = try c.decodeIfPresent(Date.self, forKey: .deletedAt)
        notes = try c.decodeIfPresent([TodoNote].self, forKey: .notes)
        participantIds = try c.decodeIfPresent([String].self, forKey: .participantIds)
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(orgId, forKey: .orgId)
        try c.encode(ownerId, forKey: .ownerId)
        try c.encode(title, forKey: .title)
        try c.encode(status, forKey: .status)
        try c.encodeIfPresent(dueDate, forKey: .dueDate)
        try c.encode(position, forKey: .position)
        try c.encode(createdBy, forKey: .createdBy)
        try c.encodeIfPresent(givenBy, forKey: .givenBy)
        try c.encodeIfPresent(handledBy, forKey: .handledBy)
        // 안 봤음(null)과 모름(칸 없음)을 캐시에서도 구분한다 — 확인 대기 카드가 오프라인에서도 위에 남게
        if ownerSeenKnown {
            if let ownerSeenAt { try c.encode(ownerSeenAt, forKey: .ownerSeenAt) } else { try c.encodeNil(forKey: .ownerSeenAt) }
        }
        try c.encodeIfPresent(completedAt, forKey: .completedAt)
        try c.encode(createdAt, forKey: .createdAt)
        try c.encode(updatedAt, forKey: .updatedAt)
        try c.encodeIfPresent(deletedAt, forKey: .deletedAt)
        try c.encodeIfPresent(notes, forKey: .notes)
        try c.encodeIfPresent(participantIds, forKey: .participantIds)
    }

    public var noteList: [TodoNote] { notes ?? [] }
    public var participants: [String] { participantIds ?? [] }

    /// 남이 넘겨준 할 일 — 이때는 부탁 배지보다 넘김 배지가 우선이다.
    public var isGivenByOther: Bool {
        guard let givenBy else { return false }
        return givenBy != ownerId
    }
    /// 남이 내 목록에 넣어 준 할 일 — 카드에 "OOO이 부탁" 배지가 뜨는 조건.
    public var isRequestedByOther: Bool { !isGivenByOther && createdBy != ownerId }
    /// 남이 대신 처리해 준 할 일.
    public var isHandledByOther: Bool {
        guard let handledBy else { return false }
        return handledBy != ownerId
    }
    /// 남이 대신 끝냈는데 주인이 아직 확인하지 않았다 — 주인 컬럼 맨 위에 고정한다(웹 `isAwaitingOwner`).
    /// 칸이 아예 없는 응답은 확인한 것으로 친다.
    public var isAwaitingOwner: Bool {
        status == .done && isHandledByOther && ownerSeenKnown && ownerSeenAt == nil
    }
}

// MARK: - 검색 · 자주 하는 일

/// `todos/search`의 한 줄 — 할 일 행에 "메모에서 걸렸으면 그 메모"가 얹혀 있다.
/// `todo.notes`에는 그 할 일의 메모가 전부 실리지만 **작성자 이름은 없다**(멤버 목록으로 붙인다).
public struct TodoSearchHit: Decodable, Sendable, Identifiable {
    public struct MatchedNote: Decodable, Sendable {
        public let id: String
        public let authorId: String
        public let content: String
        public let createdAt: Date
    }

    public let todo: Todo
    /// 제목이 아니라 메모에서 걸렸으면 그 메모(가장 최근 것 하나)
    public let matchedNote: MatchedNote?
    public var id: String { todo.id }

    private enum CodingKeys: String, CodingKey { case matchedNote }

    public init(from decoder: any Decoder) throws {
        todo = try Todo(from: decoder)
        matchedNote = try decoder.container(keyedBy: CodingKeys.self).decodeIfPresent(MatchedNote.self, forKey: .matchedNote)
    }
}

/// `todos/frequent`의 한 줄 — 최근 90일 동안 같은 제목으로 3번 이상 끝낸 일.
public struct FrequentTodo: Decodable, Sendable, Hashable {
    /// 가장 최근에 끝낸 그 일의 제목 그대로 — 추가할 때 이 글자를 쓴다
    public let title: String
    public let count: Int
}

/// `todos/list`의 응답. **유계다** — 자세한 규칙은 `docs/api-v1.md`.
public struct BoardPayload: Decodable, Sendable {
    /// 미완료는 전부, 완료는 주인별 최근 20개까지만 들어 있다.
    public let todos: [Todo]
    /// 주인 id → 그 사람이 완료한 할 일의 **총** 개수(상한과 무관한 전체).
    /// 화면은 여기서 실제로 받은 개수를 빼서 "이보다 오래된 것이 몇 개 더 있는지"를 말한다.
    public let doneTotals: [String: Int]
}

/// `bootstrap`의 응답 — 앱을 열 때 필요한 것을 한 번에(`orgs/list` · `orgs/myInvites` · `profile/me`
/// · `todos/list` · `orgs/members`). 요청 다섯 개가 잠든 서버를 여러 번 깨우던 걸 하나로 줄인다.
public struct Bootstrap: Decodable, Sendable {
    public let orgs: [OrganizationSummary]
    /// `pending`만 온다
    public let invites: [OrgInvite]
    public let profile: Profile
    /// 아래 `board`·`members`가 어느 조직의 것인지. 보낸 조직이 목록에 없으면 첫 조직이다. 조직이 없으면 nil
    public let orgId: String?
    /// 그 조직을 못 읽었으면 nil — 그 조직만 `todos/list`·`orgs/members`로 다시 읽을 것
    public let board: BoardPayload?
    public let members: [MemberSummary]?
}

public struct OrgEvent: Decodable, Sendable, Identifiable {
    public let id: String
    public let orgId: String
    public let title: String
    /// 색 **키**다. 실제 색값은 클라이언트가 갖는다(웹의 `lib/event-colors.ts`와 같은 표).
    public let color: String
    /// `YYYY-MM-DD`
    public let startDate: String
    /// 하루짜리면 `startDate`와 같다.
    public let endDate: String
    public let createdBy: String
    public let createdAt: Date
    public let updatedAt: Date
    public let deletedAt: Date?
}

public struct LedgerEntry: Decodable, Sendable, Identifiable {
    public let id: String
    public let orgId: String
    /// 돈을 낸 사람. 남 대신 적어 줄 수 있어서 `createdBy`와 다를 수 있다.
    public let payerId: String
    /// **원 단위 정수.** Double로 받지 말 것 — 합계에 오차가 쌓인다.
    public let amount: Int64
    public let title: String
    /// 쓴 날 (`YYYY-MM-DD`, KST). `createdAt`과 다르다 — 어제 쓴 걸 오늘 적는 게 정상이다.
    public let spentOn: String
    public let createdBy: String
    public let createdAt: Date
    public let updatedAt: Date
    public let deletedAt: Date?
}

/// `orgs/respondToInvite`의 응답. 수락이면 그 조직으로 바로 전환하라는 뜻이다.
public struct InviteResponse: Decodable, Sendable {
    public let orgId: String?
}

/// `todos/handleForMember`의 응답.
public struct HandoffResult: Decodable, Sendable {
    public let todo: Todo
    public let note: TodoNote
}

/// `todos/give`의 응답. 메모를 안 남겼으면 `note`가 nil이다.
/// 메모에는 작성자 이름·아바타가 **안 담긴다** — 목록을 다시 받아 맞출 것.
public struct GiveResult: Decodable, Sendable {
    public let todo: Todo
    public let note: TodoNote?
}

/// `ledger/delete`의 응답.
public struct DeletedId: Decodable, Sendable {
    public let id: String
}

// MARK: - todolight Pro

public struct MyPro: Decodable, Sendable, Equatable {
    public let active: Bool
    /// "apple" | "web" | "grant"(운영자가 준 것) — 해지는 결제한 곳에서만 된다
    public let source: String?
    public let productId: String?
    public let expiresAt: Date?
    /// 속할 수 있는 조직 수 — nil이면 제한 없음(Pro). 옛 서버는 안 보내므로 둘 다 옵셔널
    public let orgLimit: Int?
    /// 지금 속한 조직 수
    public let orgsUsed: Int?

    /// 조직을 더 만들거나 초대를 받을 수 없다
    public var orgsFull: Bool {
        guard let orgLimit, let orgsUsed else { return false }
        return orgsUsed >= orgLimit
    }
}

public struct OrgPlan: Decodable, Sendable, Equatable {
    /// nil이면 제한 없음(방장이 Pro)
    public let seatLimit: Int?
    /// 멤버 + 대기 중 초대
    public let seatsUsed: Int
    public var isFull: Bool { seatLimit.map { seatsUsed >= $0 } ?? false }
}
