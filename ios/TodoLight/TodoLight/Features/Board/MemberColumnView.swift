import SwiftUI
import UIKit
import TodoLightKit

/// 한 사람의 컬럼 — 웹 `MemberColumn.tsx`. 머리(아바타·이름·남은 개수) → 추가 칸(+마감 알약) →
/// 미완료(급한 순) → 완료(최근 끝낸 순, 3개만 펼침).
struct MemberColumnView: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    let store: BoardStore
    let member: MemberSummary
    let onHandoff: (Todo) -> Void
    let onGive: (Todo) -> Void

    @State private var draft = ""
    @State private var pickedDue: String?
    /// 마감을 직접 골랐나. 안 골랐으면 오늘인데, 날짜를 박아 두지 않는다 — 켜 둔 채 자정을 넘기면 어제로 저장됐다
    @State private var duePicked = false
    private var due: String? { duePicked ? pickedDue : Due.today() }
    @State private var dueOpen = false
    @State private var showAllDone = false
    /// 꾹 눌러 끄는 할 일 순서 바꾸기(같은 마감일 그룹 안에서만)
    @State private var reorder = ReorderState(axis: .vertical)
    @FocusState private var adding: Bool
    /// 키보드가 떠 있는 동안엔 탭바가 키보드 뒤로 숨으므로 그 자리(96)를 비워 둘 이유가 없다
    @State private var keyboardUp = false

    /// 완료는 최근 몇 개만 펼친다. 나머지는 "+N개 더 보기"(받아 둔 것만 센다)
    private static let visibleDone = 3

    private var isMe: Bool { member.userId == store.userId }

    var body: some View {
        let (sorted, allDone) = store.column(for: member.userId)
        // 남이 끝낸 내 할 일(확인 전)은 맨 위에 고정한다 — 미완료보다도 위. 완료 숨김 설정과 무관하게 보인다
        let awaiting = isMe ? store.awaitingAck(in: allDone) : []
        let done = allDone.filter { t in !awaiting.contains { $0.id == t.id } }
        let open = reorder.arrange(sorted, id: \.id)
        let shownDone = store.showDone ? (showAllDone ? done : Array(done.prefix(Self.visibleDone))) : []
        let hiddenDone = store.showDone ? done.count - shownDone.count : 0
        let notLoaded = BoardRules.notLoadedDoneCount(doneTotal: store.doneTotals[member.userId] ?? 0, loadedDone: allDone.count)
        let cards = awaiting + open + shownDone

        VStack(spacing: 0) {
            header(openCount: open.count, doneTotal: store.doneTotal(for: member.userId))
            addField(open: open)
                // 추천은 목록을 밀어내지 않고 그 위에 뜬다 — 추가 칸은 높이가 변하지 않게 만든 것이다
                .overlay(alignment: .bottom) { suggestionsPanel(open: open).alignmentGuide(.bottom) { $0[.top] - 2 } }
                .zIndex(1)
            ScrollViewReader { proxy in
            ScrollView {
                VStack(spacing: 8) {
                    // 미완료와 완료를 한 ForEach에 — 체크하면 같은 카드가 자리를 옮기며 미끄러진다(웹 layout 애니메이션)
                    ForEach(cards) { todo in
                        card(todo)
                            .id(todo.id)
                            .transition(.card)
                            .modifier(ReorderHandle(
                                id: todo.id, enabled: todo.status != .done && store.openTodoId != todo.id,
                                space: "column", state: $reorder,
                                order: { open.map(\.id) },
                                canSwap: { other in open.first { $0.id == other }.map { BoardRules.canMove(todo, near: $0) } ?? false },
                                onCommit: { id, ids in commitReorder(id, ids, sorted: sorted) }
                            ))
                    }

                    if hiddenDone > 0 {
                        dashedButton(tr("완료 \(hiddenDone)개 더 보기", "Show \(hiddenDone) more done", "完了をあと\(hiddenDone)件表示", "再显示 \(hiddenDone) 项已完成")) { showAllDone = true }
                    }
                    if store.showDone && showAllDone && notLoaded > 0 {
                        Text(tr("그 전에 끝낸 \(notLoaded)개는 여기 안 실려요", "\(notLoaded) finished earlier are not loaded here", "それ以前に完了した\(notLoaded)件はここには表示されません", "更早完成的 \(notLoaded) 项未在此显示"))
                            .font(.tlCaption).foregroundStyle(tk.inkFaint).padding(.top, 4)
                    }
                    if store.showDone && showAllDone && done.count > Self.visibleDone {
                        dashedButton(tr("완료 접기", "Collapse done", "完了をたたむ", "收起已完成")) { showAllDone = false }
                    }
                    if cards.isEmpty {
                        Text(isMe ? tr("할 일이 비어 있어요", "Nothing here", "タスクはありません", "待办是空的") : tr("남은 할 일이 없어요", "Nothing left to do", "残っているタスクはありません", "没有剩余的待办"))
                            .font(.tlCaption).foregroundStyle(tk.inkFaint)
                            .frame(maxWidth: .infinity).padding(.vertical, 32)
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(tk.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    }
                }
                .animation(reduce ? nil : Motion.cardSpring, value: cards.map(\.id))
                .coordinateSpace(.named("column"))
                .padding(.horizontal, 12)
            }
            // 하단 탭바 알약이 콘텐츠 위에 뜬다 — 마지막 카드가 그 밑에 갇히지 않게(웹 pb-tabbar).
            // 안쪽 패딩이 아니라 스크롤 영역의 여백으로 둬야 scrollTo가 "탭바 위까지 보이게"로 계산한다
            .safeAreaPadding(.bottom, keyboardUp ? 12 : 96)
            .refreshable { await store.load() }
            .scrollDismissesKeyboard(.interactively)
            .scrollDisabled(reorder.dragging != nil)
            // 아래쪽 카드를 펼치면 메모 칸·동작 줄이 탭바 밑으로 들어가 눌리지도 않았다 —
            // 펼침 애니메이션이 끝난 뒤 카드 전체가 보이게 필요한 만큼만 민다(이미 보이면 그대로)
            .onChange(of: store.openTodoId) { _, id in
                guard let id, cards.contains(where: { $0.id == id }) else { return }
                Task {
                    try? await Task.sleep(for: .milliseconds(180))
                    Motion.run(Motion.quick, reduce: reduce) { proxy.scrollTo(id) }
                }
            }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardUp = true }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in keyboardUp = false }
            // 펼친 카드의 메모·편집 칸에 포커스가 가면 그 카드 아래 끝(입력 줄·버튼)이 키보드 위로 오게 민다.
            // 컬럼 높이가 화면과 비슷하면 ScrollView가 스스로 따라가지 않았다. 추가 칸은 맨 위라 해당 없음
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                guard !adding, let id = store.openTodoId, cards.contains(where: { $0.id == id }) else { return }
                Motion.run(Motion.quick, reduce: reduce) { proxy.scrollTo(id, anchor: .bottom) }
            }
            }
        }
        // 잠금화면 "할 일 추가" — 내 컬럼만 받는다
        .onAppear { if isMe && QuickAdd.shared.consume() { adding = true } }
        .onChange(of: QuickAdd.shared.pending) { _, now in
            if now && isMe && QuickAdd.shared.consume() { adding = true }
        }
        /*
          컬럼은 카드가 아니라 **레인**이다 — 반투명 흰 면에 가는 안쪽 선만 둔다(웹 `bg-surface/45`).
          그 안의 할 일 카드가 흰색 + 그림자로 떠야 해서, 컬럼까지 흰 카드로 칠하면 카드 경계가 사라진다.
          위쪽 시간대 빛도 이 면을 통과해 비친다. 내 컬럼만 한 단계 진하게.
        */
        .background(tk.surface.opacity(isMe ? 0.7 : 0.45), in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 28, style: .continuous).strokeBorder(tk.glassBorder, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        .padding(.horizontal, 12)
    }

    private func header(openCount: Int, doneTotal: Int) -> some View {
        HStack(spacing: 10) {
            ZoomableAvatar(member: member, size: 32)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 4) {
                    Text(member.displayName).font(.tl(17, .bold)).foregroundStyle(tk.ink).lineLimit(1)
                    if isMe { Text(tr("(나)", "(You)", "（自分）", "（我）")).font(.tl(12)).foregroundStyle(tk.inkFaint) }
                }
                Text(tr("남은 일 \(openCount)개", "\(openCount) left", "残り \(openCount)件", "剩余 \(openCount) 项") + (doneTotal > 0 ? tr(" · 완료 \(doneTotal)", " · \(doneTotal) done", " · 完了 \(doneTotal)", " · 已完成 \(doneTotal)") : ""))
                    .font(.tl(12)).monospacedDigit().foregroundStyle(tk.inkMuted)
            }
            Spacer(minLength: 0)
            if member.role != .member {
                BadgeView(member.role == .owner ? tr("방장", "Owner", "オーナー", "所有者") : tr("관리자", "Admin", "管理者", "管理员"))
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, 12)
    }

    /// 추가 칸은 높이가 변하지 않는다 — 보내기 버튼이 칸 **안에** 늘 자리를 지키고,
    /// 마감은 그 아래 알약 한 줄이 지킨다(누를 때만 레일이 열린다).
    private func addField(open: [Todo]) -> some View {
        let empty = draft.trimmingCharacters(in: .whitespaces).isEmpty
        return VStack(alignment: .leading, spacing: 6) {
            ZStack(alignment: .trailing) {
                // 흰 알약 입력창 + 오른쪽 끝 검정 원 버튼 — 레인 위에서 한 단 떠 있어야 "여기에 적는다"가 보인다
                TextField("", text: $draft, prompt: placeholder(isMe ? tr("할 일 추가", "Add a to-do", "タスクを追加", "添加待办") : tr("\(member.displayName)님에게 부탁하기", "Ask \(member.displayName) to do something", "\(member.displayName)さんにお願いする", "委托给 \(member.displayName)"), tk))
                    .focused($adding)
                    .submitLabel(.done)
                    .onSubmit(submit)
                    .font(.tl(16))
                    .foregroundStyle(tk.ink)
                    .padding(.leading, 18)
                    .padding(.trailing, 48)
                    .frame(minHeight: 48)
                    .background(tk.surface, in: Capsule())
                    .shadow(color: tk.isDark ? .clear : .black.opacity(0.05), radius: 10, y: 4)
                Button(action: submit) {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(empty ? tk.inkFaint : tk.accentInk)
                        .frame(width: 36, height: 36)
                        .background(empty ? tk.accentSoft : tk.accent, in: Circle())
                        .animation(.easeOut(duration: 0.15), value: empty)
                }
                .buttonStyle(PressScale())
                .disabled(empty)
                .padding(.trailing, 6)
                .accessibilityLabel(tr("추가", "Add", "追加", "添加"))
            }
            let pill = DuePillView(value: due, onChange: { pickedDue = $0; duePicked = true }, open: $dueOpen)
            pill
            pill.rail()
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 10)
    }

    /// 자주 하는 일 추천 — 이 컬럼 주인이 3번 이상 끝낸 일(웹 MemberColumn `suggestions`).
    /// 지금 남아 있는 일은 뺀다. 글자를 치고 있으면 그 글자가 들어간 것만 남긴다 — 자동 완성처럼 쓴다.
    private func suggestions(open: [Todo]) -> [FrequentTodo] {
        let list = store.frequent[member.userId] ?? []
        guard !list.isEmpty else { return [] }
        let openKeys = Set(open.map { Self.frequentKey($0.title) })
        let typed = Self.frequentKey(draft)
        return Array(list.filter { f in
            let key = Self.frequentKey(f.title)
            if openKeys.contains(key) { return false }
            return typed.isEmpty || (key.contains(typed) && key != typed)
        }.prefix(5))
    }

    /// 같은 일인지 가르는 열쇠 — 웹 `frequentKey`와 같다(대소문자·띄어쓰기·끝 문장부호만 무시한다)
    static func frequentKey(_ title: String) -> String {
        var s = title.precomposedStringWithCanonicalMapping.lowercased()
        s.removeAll { $0.isWhitespace }
        while let last = s.last, ".!?~…。、，,!？！".contains(last) { s.removeLast() }
        return s
    }

    /// 입력칸에 포커스가 있는 동안만 뜬다. 칩을 누르면 바로 그 제목으로 추가한다
    @ViewBuilder private func suggestionsPanel(open: [Todo]) -> some View {
        let items = suggestions(open: open)
        if adding && !dueOpen && !items.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(tr("자주 하는 일", "You often do", "よくやるタスク", "常做的待办")).font(.tl(12, .medium)).foregroundStyle(tk.inkFaint)
                FlowLayout(spacing: 6) {
                    ForEach(items, id: \.title) { f in
                        Button { add(f.title) } label: {
                            HStack(spacing: 4) {
                                Text(f.title).font(.tl(14)).foregroundStyle(tk.ink).lineLimit(1)
                                Text(tr("\(f.count)번", plural(f.count, "time"), "\(f.count)回", "\(f.count)次")).font(.tl(12)).foregroundStyle(tk.inkFaint)
                            }
                            .padding(.horizontal, 12).padding(.vertical, 7)
                            .background(tk.surface, in: Capsule())
                            .overlay(Capsule().strokeBorder(tk.hairline, lineWidth: 1))
                        }
                        .buttonStyle(PressScale(scale: 0.95))
                    }
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .keepsKeyboard()
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .background(tk.glassBgStrong, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(tk.glassBorder, lineWidth: 1))
            .shadow(color: .black.opacity(tk.isDark ? 0 : 0.1), radius: 20, y: 10)
            .padding(.horizontal, 12)
            .transition(.opacity)
        }
    }

    private func dashedButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.tlCaption).foregroundStyle(tk.inkMuted)
                .frame(maxWidth: .infinity).padding(.vertical, 8)
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(tk.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
        }
        .buttonStyle(PressScale(scale: 0.98))
    }

    /// 놓았을 때 — 이웃 position 평균으로 한 번만 보낸다
    private func commitReorder(_ id: String, _ ids: [String], sorted: [Todo]) {
        if let position = BoardRules.reorderedPosition(of: id, in: ids.compactMap { i in sorted.first { $0.id == i } }) {
            store.reorder(id, to: position)
        }
    }

    private func submit() { add(draft) }

    private func add(_ title: String) {
        store.create(title: title, ownerId: member.userId, dueDate: due)
        draft = ""
        duePicked = false
        dueOpen = false
        // 연달아 적을 수 있게 칸을 비우고 포커스는 남긴다
        adding = true
    }

    private func card(_ todo: Todo) -> some View {
        TodoCardView(
            store: store,
            todo: todo,
            open: store.openTodoId == todo.id,
            onToggleOpen: {
                Motion.run(Motion.quick, reduce: reduce) {
                    store.openTodoId = store.openTodoId == todo.id ? nil : todo.id
                }
            },
            onCheck: {
                // 확인 대기 카드의 체크는 "봤다" — 완료를 풀지 않는다. 그 뒤의 체크부터 예전처럼 되돌리기다
                if todo.ownerId == store.userId && todo.isAwaitingOwner { store.acknowledge(todo); return }
                // 남의 할 일을 끝내는 건 "대신 처리" — 메모를 반드시 받는다
                if todo.status != .done && todo.ownerId != store.userId { onHandoff(todo) } else { store.toggle(todo) }
            },
            onGive: { onGive(todo) }
        )
    }
}
