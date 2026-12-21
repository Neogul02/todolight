import ActivityKit
import AppIntents
import Foundation
import TodoLightKit

/// 잠금화면 라이브 액티비티 — **앱과 위젯 두 타깃에 같이 컴파일된다**(project.yml).
/// 앱이 띄우고 고치며(`MyTodosActivity`), 위젯 확장이 그린다(`MyTodosLiveActivity`).
///
/// 잠금화면 위젯은 iOS가 칸을 정해 둬서 직사각형(세 줄 남짓)보다 커질 수 없다. 내비·음악 앱처럼 잠금화면
/// 아래를 넓게 쓰는 건 라이브 액티비티뿐이라 "크게 보기"는 이걸로 한다. 대신 한 번 켜면 최대 8시간
/// 떠 있다가 iOS가 내린다 — 계속 띄워 두는 수단이 아니라 "오늘 이거 하자"를 붙여 두는 수단이다.
struct MyTodosAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable, Sendable {
        struct Row: Codable, Hashable, Sendable {
            let id: String
            let title: String
            /// 내 것만 눌러서 끝낸다 — 같이하기로 참여한 남의 할 일은 "대신 처리"(메모 필요)다
            let mine: Bool
        }

        let openCount: Int
        let rows: [Row]
        /// "ko" | "en" | "ja" | "zh" — 위젯 확장은 앱 설정을 못 읽는다
        let lang: String

        /// 잠금화면 카드에 다섯 줄까지 — 그 이상은 높이(160pt)를 넘는다
        static let maxRows = 5
        /// 라이브 액티비티 데이터는 4KB 한도다. 긴 메모를 제목에 붙여 넣는 사람이 있어(수백 자) 잘라 둔다 —
        /// 어차피 한 줄로 그린다
        static let maxTitle = 60

        init(openCount: Int, rows: [Row], lang: String) {
            self.openCount = openCount
            self.rows = rows
            self.lang = lang
        }

        /// 위젯과 같은 스냅숏에서 만든다 — 순서·"내 것" 판정이 위젯과 한 곳에서 나온다
        init(_ s: WidgetSnapshot) {
            self.init(
                openCount: s.openCount,
                rows: s.items.prefix(Self.maxRows).map { item in
                    let title = item.title.count > Self.maxTitle ? String(item.title.prefix(Self.maxTitle)) + "…" : item.title
                    return Row(id: item.id, title: title, mine: item.mine == true)
                },
                lang: s.lang
            )
        }
    }

    /// 띄울 때의 조직 이름 — 조직을 바꾸면 내용은 새 조직 것으로 바뀌므로 표시에 쓰지 않고 남겨만 둔다
    let orgName: String
}

/// 라이브 액티비티의 줄을 눌러 끝내기. `LiveActivityIntent`라 **앱 프로세스에서** 돈다(앱이 꺼져 있으면
/// 뒤에서 깨운다) — 그래야 끝낸 뒤 라이브 액티비티를 바로 고칠 수 있다(위젯 확장은 못 고친다).
/// 두 타깃 모두 이 타입을 알아야 하지만 실제 일은 타깃마다 있는 `ActivityActions.complete`가 한다.
struct CompleteFromActivityIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "할 일 끝내기"
    static let isDiscoverable = false

    @Parameter(title: "할 일") var todoId: String

    init() {}
    init(todoId: String) { self.todoId = todoId }

    func perform() async throws -> some IntentResult {
        await ActivityActions.complete(todoId)
        return .result()
    }
}
