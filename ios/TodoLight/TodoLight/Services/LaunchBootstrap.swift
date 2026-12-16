import Foundation
import TodoLightKit

/// 앱을 열 때 서버에 **한 번만** 묻는다(`/api/v1/bootstrap`).
///
/// 예전엔 조직 목록·받은 초대(BoardRootView)와 보드·멤버·프로필(BoardStore)이 요청 다섯 개로 따로 나갔다.
/// 잠든 서버리스는 동시에 온 요청 다섯 개에 인스턴스를 여럿 깨우기도 하고, 요청마다 로그인 확인과
/// 앞단 처리가 붙는다. 여기서 한 요청을 띄워 두고 두 화면이 같은 응답을 나눠 쓴다.
///
/// - 각자 **처음 한 번만** 받아 간다. 그 뒤의 새로고침(당겨서·화면 복귀·쓰기 뒤 재조회)은 예전 경로다.
/// - 실패하면 nil — 부른 쪽이 예전 경로로 다시 읽는다. 오류 문구·오프라인 판정은 그 경로가 맡는다.
/// - 보드는 **같은 조직일 때만** 쓴다. 그 사이 조직을 바꿨으면 버린다.
@MainActor
final class LaunchBootstrap {
    static let shared = LaunchBootstrap()

    private var task: Task<Bootstrap?, Never>?
    private var orgsTaken = false
    private var boardTaken = false

    private func start(orgId: String?) -> Task<Bootstrap?, Never> {
        if let task { return task }
        let t = Task { try? await Backend.shared.api.bootstrap(orgId: orgId) }
        task = t
        return t
    }

    /// BoardRootView의 첫 목록 읽기
    func takeOrgs(lastOrgId: String?) async -> Bootstrap? {
        guard !orgsTaken else { return nil }
        orgsTaken = true
        return await start(orgId: lastOrgId).value
    }

    /// BoardStore의 첫 load — 그 조직의 보드·멤버가 다 실려 있을 때만
    func takeBoard(orgId: String) async -> Bootstrap? {
        guard !boardTaken else { return nil }
        boardTaken = true
        guard let b = await start(orgId: orgId).value,
              b.orgId == orgId, b.board != nil, b.members != nil else { return nil }
        return b
    }

    /// 로그아웃 — 다음 계정은 처음부터
    func reset() {
        task?.cancel()
        task = nil
        orgsTaken = false
        boardTaken = false
    }
}
