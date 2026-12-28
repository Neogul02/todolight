import Foundation
import Observation
import TodoLightKit

/// 초대 링크가 앱을 열었다는 신호. 로그인 전에 눌렀으면 로그인(가입)할 때까지 들고 있는다 —
/// 가입하고 나서 링크를 다시 찾아 누르게 하지 않는다.
@MainActor
@Observable
final class JoinRequest {
    static let shared = JoinRequest()
    private(set) var code: String?

    func open(_ url: URL) { code = InviteCode.normalize(url.absoluteString) }

    /// 받았으면 비운다 — 같은 링크를 다시 눌러도 또 열리게
    func consume() -> String? {
        defer { code = nil }
        return code
    }
}
