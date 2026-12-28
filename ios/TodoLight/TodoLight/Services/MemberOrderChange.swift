import Foundation
import Observation

/// 조직 화면에서 멤버 순서를 바꿨다는 소식 — 보드가 다시 읽기를 기다리지 않고 바로 따라간다.
/// (`MyProfileChange`와 같은 이유: 보드의 순서는 `BoardStore`가 들고 있고 조직 화면은 그걸 모른다)
@MainActor
@Observable
final class MemberOrderChange {
    static let shared = MemberOrderChange()

    struct Change: Equatable {
        let orgId: String
        let order: [String]
        let at: Date
    }

    private(set) var latest: Change?

    /// 옮긴 순간과 저장이 끝난 순간에 한 번씩 — 그 사이 출발한 읽기는 옛 순서를 들고 온다
    func publish(orgId: String, order: [String]) {
        latest = Change(orgId: orgId, order: order, at: Date())
    }

    func reset() { latest = nil }
}
