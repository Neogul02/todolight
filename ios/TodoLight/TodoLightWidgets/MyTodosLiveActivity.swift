import ActivityKit
import SwiftUI
import WidgetKit

/// 잠금화면 라이브 액티비티 — 위젯 칸(세 줄)보다 크게, 내 할 일 네 줄을 잠금화면 아래에 띄운다.
/// 다이내믹 아일랜드에는 남은 개수만. 띄우고 고치는 건 앱이 한다(`MyTodosActivity`).
struct MyTodosLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MyTodosAttributes.self) { context in
            ActivityLockView(state: context.state)
        } dynamicIsland: { context in
            let s = context.state
            let t = Words(lang: s.lang)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("todolight", systemImage: "checklist")
                        .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(t.remaining(s.openCount)).font(.caption).monospacedDigit()
                        .foregroundStyle(.secondary).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    ActivityRows(state: s, limit: 3, font: .subheadline)
                        .padding(.horizontal, 4)
                }
            } compactLeading: {
                Image(systemName: "checklist")
            } compactTrailing: {
                CountMark(count: s.openCount)
            } minimal: {
                CountMark(count: s.openCount)
            }
        }
    }
}

/// 잠금화면 카드 — 높이 한도(160pt) 안에서 네 줄을 본문 크기로
private struct ActivityLockView: View {
    let state: MyTodosAttributes.ContentState

    var body: some View {
        let t = Words(lang: state.lang)
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("todolight", systemImage: "checklist").font(.caption.weight(.semibold))
                Spacer()
                Text(t.remaining(state.openCount)).font(.caption).monospacedDigit()
            }
            .foregroundStyle(.secondary)
            ActivityRows(state: state, limit: 4, font: .body.weight(.medium))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
    }
}

private struct ActivityRows: View {
    let state: MyTodosAttributes.ContentState
    let limit: Int
    let font: Font

    var body: some View {
        let t = Words(lang: state.lang)
        VStack(alignment: .leading, spacing: 6) {
            if state.rows.isEmpty {
                Label(t.allDone, systemImage: "checkmark.circle.fill").font(font)
            } else {
                ForEach(state.rows.prefix(limit), id: \.id) { row in
                    ActivityRow(row: row, t: t, font: font)
                        .transition(.asymmetric(
                            insertion: .push(from: .bottom),
                            removal: .move(edge: .leading).combined(with: .opacity)
                        ))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// 한 줄 — 위젯 줄과 같다: 내 것이면 줄 전체가 끝내기 버튼, 남의 것(같이하기)은 누르면 앱이 열린다
private struct ActivityRow: View {
    let row: MyTodosAttributes.ContentState.Row
    let t: Words
    let font: Font

    var body: some View {
        let line = HStack(spacing: 10) {
            Image(systemName: row.mine ? "circle" : "person.2").foregroundStyle(.secondary)
            Text(row.title).lineLimit(1)
        }
        .font(font)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())

        if row.mine {
            Button(intent: CompleteFromActivityIntent(todoId: row.id)) { line }
                .buttonStyle(.plain)
                .accessibilityLabel(t.markDone(row.title))
        } else {
            line
        }
    }
}

private struct CountMark: View {
    let count: Int
    var body: some View {
        if count == 0 {
            Image(systemName: "checkmark")
        } else {
            Text("\(count)").monospacedDigit()
                .contentTransition(.numericText(value: Double(count)))
        }
    }
}

/// 라이브 액티비티 버튼은 앱 프로세스에서 돌아서(`LiveActivityIntent`) 여기 올 일이 없다 —
/// 두 타깃이 같은 intent 타입을 알아야 해서 이름만 맞춰 둔다. 혹시 오면 위젯 체크와 같게 한다.
enum ActivityActions {
    static func complete(_ todoId: String) async {
        _ = try? await CompleteTodoIntent(todoId: todoId).perform()
    }
}
