import ActivityKit
import TodoLightKit
import WidgetKit

/// 잠금화면 라이브 액티비티를 띄우고·고치고·내린다(앱 전용 — 위젯 확장은 그리기만 한다).
///
/// - 내용은 위젯과 같은 스냅숏(`SharedStore`)이다. 보드가 스냅숏을 새로 쓸 때마다 같이 고친다(`BoardStore`).
/// - **서버 푸시로 고치지 않는다.** 앱이 꺼져 있는 동안 팀원이 내 컬럼에 넣은 일은 앱을 열 때 반영된다.
///   라이브 액티비티 줄을 눌러 끝내는 건 앱이 뒤에서 깨어나 바로 고친다(`ActivityActions`).
/// - 최대 8시간 뒤 iOS가 내린다. 다시 켜는 건 사람이 한다 — 스스로 다시 띄우면 밀어서 치운 사람에게 또 뜬다.
///
/// `Activity`가 Sendable이 아니라 메인 액터에 묶지 않는다 — 함수 안에서만 만지고 넘기지 않는다.
enum MyTodosActivity {
    private static var current: [Activity<MyTodosAttributes>] {
        Activity<MyTodosAttributes>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    static var isRunning: Bool { !current.isEmpty }

    /// 설정 앱에서 라이브 액티비티를 꺼 두면 false — 켜기 버튼 대신 그 사실을 알린다
    static var isAllowed: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    /// 앱이 앞에 있을 때만 띄울 수 있다(iOS 규칙) — 설정 화면의 버튼이 부른다
    static func start() throws {
        guard !isRunning else { return }
        let snapshot = SharedStore.load()
        _ = try Activity.request(
            attributes: MyTodosAttributes(orgName: snapshot?.orgName ?? ""),
            content: .init(state: state(snapshot), staleDate: nil),
            pushType: nil
        )
    }

    static func sync(_ snapshot: WidgetSnapshot?) async {
        let content = ActivityContent(state: state(snapshot), staleDate: nil)
        for activity in current { await activity.update(content) }
    }

    /// 끄기·로그아웃 — 잠금화면에 남의 할 일이 남으면 안 된다
    static func endAll() async {
        for activity in Activity<MyTodosAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    private static func state(_ snapshot: WidgetSnapshot?) -> MyTodosAttributes.ContentState {
        snapshot.map(MyTodosAttributes.ContentState.init)
            ?? .init(openCount: 0, rows: [], lang: AppLang.current.rawValue)
    }
}

/// 라이브 액티비티 줄을 눌렀을 때(앱 프로세스) — 위젯 체크(`CompleteTodoIntent`)와 같은 순서다:
/// 먼저 빼서 다시 그리고, 서버가 거절하면 돌려놓는다.
enum ActivityActions {
    static func complete(_ todoId: String) async {
        guard let before = SharedStore.removeItem(todoId) else { return }
        await MyTodosActivity.sync(SharedStore.load())
        WidgetCenter.shared.reloadAllTimelines()
        do {
            _ = try await Backend.shared.api.setTodoStatus(todoId: todoId, status: .done)
        } catch {
            SharedStore.save(before)
            await MyTodosActivity.sync(before)
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
