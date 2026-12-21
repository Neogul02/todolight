import Foundation
import Observation
import TodoLightKit

/// 내 설정에서 사진·이름을 바꿨다는 소식 — 보드가 그 자리에서 내 얼굴을 갈아 끼운다.
///
/// 보드의 내 아바타(탭바·칩·컬럼·메모 작성자)는 `BoardStore.members`가 들고 있는데, 내 설정은
/// 그 store를 모른다. 예전엔 보드로 돌아왔을 때의 다시 읽기만 믿었는데, 업로드가 끝나기 전에
/// 돌아오면 그 읽기가 옛 주소를 들고 와 앱을 다시 켤 때까지 옛 사진이 남았다.
/// 서버 응답을 기다리지 않고 바로 고치고, 그보다 먼저 출발한 읽기가 덮지 못하게 시각을 같이 남긴다.
@MainActor
@Observable
final class MyProfileChange {
    static let shared = MyProfileChange()

    struct Change: Equatable {
        let displayName: String
        let avatarUrl: String?
        let at: Date
    }

    private(set) var latest: Change?

    func publish(_ p: Profile) {
        latest = Change(displayName: p.displayName, avatarUrl: p.avatarUrl, at: Date())
    }

    /// 로그아웃 — 다음 계정에 옛 사람의 얼굴이 씌워지면 안 된다
    func reset() { latest = nil }
}
