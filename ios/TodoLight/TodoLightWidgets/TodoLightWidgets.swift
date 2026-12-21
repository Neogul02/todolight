import SwiftUI
import TodoLightKit
import WidgetKit

/// 잠금화면·홈 위젯 — 앱이 App Group에 남긴 "내 할 일"(`WidgetSnapshot`)을 그린다.
///
/// 서버를 직접 부르지 않는다. 위젯은 따로 도는 프로세스라 로그인 세션이 없고, 하루 갱신 예산도
/// 수십 번뿐이다. 대신 앱이 보드를 받을 때마다 스냅숏을 쓰고 다시 그리게 한다.
@main
struct TodoLightWidgetBundle: WidgetBundle {
    var body: some Widget {
        MyTodosWidget()
        MyTodosLiveActivity()
        QuickAddControl()
    }
}

struct MyTodosWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TodoLightMyTodos", provider: Provider()) { entry in
            MyTodosView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName(Words.device.widgetName)
        .description(Words.device.widgetDescription)
        .supportedFamilies([
            .accessoryCircular, .accessoryRectangular, .accessoryInline,
            .systemSmall, .systemMedium, .systemLarge,
        ])
    }
}

struct Entry: TimelineEntry {
    let date: Date
    /// nil이면 로그인 전이거나 앱을 아직 한 번도 안 연 것
    let snapshot: WidgetSnapshot?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: .now, snapshot: .sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        // 위젯 고르는 화면에서는 아직 저장된 게 없어도 모양을 보여 준다
        completion(Entry(date: .now, snapshot: SharedStore.load() ?? (context.isPreview ? .sample : nil)))
    }

    /// 한 장뿐이다 — 위젯은 날짜를 그리지 않으므로 자정에 다시 그릴 것이 없다(순서는 앱이 정해 둔 그대로다:
    /// 자정이 지나 "오늘"이 "지남"이 돼도 둘의 앞뒤는 바뀌지 않는다). 내용이 바뀌면 앱이 `reloadAllTimelines`로 알린다.
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [Entry(date: .now, snapshot: SharedStore.load())], policy: .never))
    }
}

// MARK: - 그림

struct MyTodosView: View {
    @Environment(\.widgetFamily) private var family
    let entry: Entry

    var body: some View {
        if let s = entry.snapshot {
            let t = Words(lang: s.lang)
            switch family {
            case .accessoryCircular: circular(s, t)
            case .accessoryRectangular: rectangular(s, t)
            case .accessoryInline: inline(s, t)
            case .systemLarge: list(s, t, rows: 9)
            default: list(s, t, rows: 4)
            }
        } else {
            signedOut
        }
    }

    // 잠금화면 위젯은 색을 잃는다(vibrant) — 구분은 굵기와 기호로만 한다

    /// 동그라미는 제목이 안 들어간다 — 숫자 하나만(설명 글자 없이)
    private func circular(_ s: WidgetSnapshot, _ t: Words) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            if s.openCount == 0 {
                Image(systemName: "checkmark").font(.title2.weight(.semibold))
            } else {
                Text("\(s.openCount)").font(.title.weight(.bold)).monospacedDigit()
                    .contentTransition(.numericText(value: Double(s.openCount)))
            }
        }
        .accessibilityLabel(t.remaining(s.openCount))
    }

    /// 잠금화면 — 급한 것 세 줄. 「N개 남음」 같은 머리줄은 두지 않는다: 칸이 작아 그 한 줄이 할 일 하나를 밀어냈다.
    /// 줄을 누르면 끝난다.
    ///
    /// 칸 크기는 iOS가 정한다(직사각형이 가장 크다). 예전엔 캡션 글자 세 줄이라 칸 아래 삼분의 일이 비어 있었다 —
    /// 칸을 꽉 채우는 가장 큰 글자부터 해 보고, 안 들어가면(작은 기기·큰 글씨 설정) 한 단계씩 줄인다.
    /// 그보다 크게 보려면 라이브 액티비티(`MyTodosLiveActivity`)다.
    private func rectangular(_ s: WidgetSnapshot, _ t: Words) -> some View {
        ViewThatFits(in: .vertical) {
            rectangularRows(s, t, font: .subheadline.weight(.medium), spacing: 2)
            rectangularRows(s, t, font: .footnote.weight(.medium), spacing: 1)
            rectangularRows(s, t, font: .caption, spacing: 1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func rectangularRows(_ s: WidgetSnapshot, _ t: Words, font: Font, spacing: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: spacing) {
            if s.items.isEmpty {
                Label(t.allDone, systemImage: "checkmark").font(.headline)
            } else {
                ForEach(s.items.prefix(3), id: \.id) { item in
                    row(item, t, compact: true, font: font)
                        .transition(.asymmetric(insertion: .push(from: .bottom), removal: .opacity))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func inline(_ s: WidgetSnapshot, _ t: Words) -> some View {
        // 한 줄뿐이라 가장 급한 하나만
        if let first = s.items.first {
            Text("\(Image(systemName: "circle")) \(first.title)")
        } else {
            Text("\(Image(systemName: "checkmark")) \(t.allDone)")
        }
    }

    /// 홈 화면 — 내 할 일 위에서부터(보드 컬럼과 같은 순서), **체크 줄만**. 개수·조직 이름 머리줄도,
    /// 마감 날짜도 그리지 않는다: 작은 칸에서 그 글자들이 할 일 제목 자리를 먹었다. 몇 개 남았는지·언제까지인지는
    /// 앱이 말한다 — 위젯은 "다음에 뭘 하지"만 답한다
    private func list(_ s: WidgetSnapshot, _ t: Words, rows: Int) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if s.items.isEmpty {
                Spacer(minLength: 0)
                Label(t.allDone, systemImage: "checkmark.circle.fill").font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)
                Spacer(minLength: 0)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    // 끝낸 줄은 왼쪽으로 밀려 사라지고, 아래 줄이 올라와 그 자리를 채운다 —
                    // 위젯은 항목 id가 같은 줄끼리 이어 그리므로 다음 그림과의 차이만 움직인다
                    ForEach(s.items.prefix(rows), id: \.id) { item in
                        row(item, t, compact: false)
                            .transition(.asymmetric(
                                insertion: .push(from: .bottom),
                                removal: .move(edge: .leading).combined(with: .opacity)
                            ))
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    /// 한 줄 — **줄 전체가 체크 버튼이다**(예전엔 작은 동그라미만 눌렸다).
    ///
    /// 누르는 순간: `invalidatableContent()`가 그 줄을 시스템의 "처리 중" 모습(흐리게)으로 바꾼다.
    /// 서버가 받으면(보통 0.5초): 위젯이 다시 그려지며 그 줄이 왼쪽으로 밀려 사라지고 아래 줄이 올라온다.
    ///
    /// **Toggle로 하지 말 것.** Toggle은 누른 줄이 "켜진 채로" 다시 그려지길 기다리는데, 끝낸 줄은 목록에서
    /// 빠지므로 누른 위젯만 흐린 채 멈췄다(같은 순간 다른 위젯은 정상으로 바뀌었다 — 시뮬레이터에서 재현).
    /// 내 것이 아닌 줄(같이하기로 참여한 남의 할 일)은 끝내려면 메모가 필요한 "대신 처리"라 버튼이 아니다 —
    /// 누르면 위젯 기본 동작대로 앱이 열린다.
    @ViewBuilder
    private func row(_ item: WidgetSnapshot.Item, _ t: Words, compact: Bool, font: Font? = nil) -> some View {
        let mine = item.mine == true
        let line = HStack(spacing: compact ? 4 : 8) {
            Image(systemName: mine ? "circle" : "person.2")
                .font(font ?? (compact ? .caption : .body))
                .foregroundStyle(.secondary)
            Text(item.title).font(font ?? (compact ? .caption : .subheadline)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: compact ? 0 : 28, alignment: .leading)
        .contentShape(Rectangle())

        if mine {
            Button(intent: CompleteTodoIntent(todoId: item.id)) { line }
                .buttonStyle(.plain)
                .invalidatableContent()
                .accessibilityLabel(t.markDone(item.title))
        } else {
            line
        }
    }

    private var signedOut: some View {
        VStack(spacing: 4) {
            Image(systemName: "checklist")
            if family != .accessoryCircular {
                Text(Words.device.openApp)
                    .font(.caption).multilineTextAlignment(.center)
            }
        }
    }
}

// MARK: - 말

struct Words {
    /// "ko" | "en" | "ja" | "zh" — 모르는 값은 영어(앱 `AppLang.device`와 같은 규칙)
    let lang: String
    init(lang: String) { self.lang = ["ko", "ja", "zh"].contains(lang) ? lang : "en" }

    /// 위젯 갤러리·제어 센터처럼 앱 설정을 읽기 전에 그려지는 곳은 기기 언어를 따른다
    static var device: Words { Words(lang: deviceLang) }
    static var deviceLang: String {
        let first = Locale.preferredLanguages.first ?? "ko"
        return first.hasPrefix("ko") ? "ko" : first.hasPrefix("ja") ? "ja" : first.hasPrefix("zh") ? "zh" : "en"
    }

    /// 네 언어를 한 자리에 나란히 — 하나만 고치는 사고를 막는다
    private func w(_ ko: String, _ en: String, _ ja: String, _ zh: String) -> String {
        lang == "ko" ? ko : lang == "ja" ? ja : lang == "zh" ? zh : en
    }

    var widgetName: String { w("내 할 일", "My to-dos", "自分のタスク", "我的待办") }
    var widgetDescription: String { w("내 할 일을 위에서부터 — 눌러서 끝내요", "Your top to-dos — tap to check off", "上から自分のタスクを — タップで完了", "从上到下显示我的待办 — 点按即完成") }
    var quickAdd: String { w("할 일 추가", "Add a to-do", "タスクを追加", "添加待办") }
    var quickAddDescription: String { w("todolight를 열고 바로 적어요", "Open todolight and start typing", "todolightを開いてすぐに書けます", "打开 todolight 直接记下") }

    var todo: String { w("할 일", "to-do", "タスク", "待办") }
    var allDone: String { w("다 끝냈어요", "All done", "すべて完了", "全部完成") }
    /// 위젯 갤러리의 예시 줄 — 영어·일본어 기기에서 한국어 예시가 뜨지 않게
    var sampleTitles: [String] {
        [w("보고서 마무리", "Finish the report", "レポートを仕上げる", "完成报告"),
         w("장보기", "Groceries", "買い出し", "买菜"),
         w("택배 반품", "Return the package", "荷物を返品する", "退回包裹")]
    }
    var openApp: String { w("앱을 열어 로그인해 주세요", "Open the app to sign in", "アプリを開いてログインしてください", "打开应用登录") }
    func markDone(_ title: String) -> String { w("\(title) 끝내기", "Mark \(title) done", "\(title)を完了にする", "完成「\(title)」") }
    func remaining(_ n: Int) -> String { w("남은 할 일 \(n)", "\(n) to-do\(n == 1 ? "" : "s") left", "残りのタスク \(n)", "剩余待办 \(n)") }
}

extension WidgetSnapshot {
    /// 위젯 고르는 화면·자리표시용
    static let sample = WidgetSnapshot(
        orgName: "todolight", openCount: 3,
        items: [
            .init(id: "1", title: Words.device.sampleTitles[0], dueDate: nil, mine: true),
            .init(id: "2", title: Words.device.sampleTitles[1], dueDate: nil, mine: true),
            .init(id: "3", title: Words.device.sampleTitles[2], dueDate: nil, mine: true),
        ],
        lang: Words.deviceLang
    )
}
