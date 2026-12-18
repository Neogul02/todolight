import SwiftUI
import TodoLightKit

/// 할 일 검색 — 웹 `SearchSheet.tsx`. **끝낸 일까지** 제목과 메모에서 찾는다.
///
/// 보드 캐시를 거르지 않고 서버에 묻는다. 보드는 완료를 주인별 최근 20개만 받아 오므로
/// 캐시만 뒤지면 "예전에 누가 했던 일"이 안 나온다(CLAUDE.md 「보드 조회를 유계로」).
///
/// 사람 칩으로 좁힐 수 있고, 사람만 고르고 검색어를 비우면 그 사람이 최근에 한 일이 나온다.
/// 결과를 누르면 메모가 펼쳐진다 — "그때 어떻게 했더라"의 답은 대개 메모에 있다.
struct SearchSheet: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    let store: BoardStore

    /// 서버가 한 번에 주는 최대 개수(`searchTodos`의 SEARCH_LIMIT)와 같아야 한다
    private static let limit = 50

    private enum Phase: Equatable { case idle, loading, ready, failed }
    private struct Key: Equatable { let query: String; let ownerId: String? }

    @State private var text = ""
    /// 입력이 멎은 뒤(250ms)에만 확정한다 — 치는 동안 매 글자마다 서버로 가지 않게
    @State private var query = ""
    @State private var ownerId: String?
    @State private var expanded: String?
    @State private var hits: [TodoSearchHit] = []
    @State private var phase: Phase = .idle
    /// 새 검색어로 다시 찾는 중 — 목록을 스켈레톤으로 바꾸지 않고 흐리게만 둔다(눈이 따라갈 수 있게)
    @State private var refreshing = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(tr("검색", "Search", "検索", "搜索")).font(.tlTitle).foregroundStyle(tk.ink).padding(.bottom, 12)

            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 15, weight: .medium)).foregroundStyle(tk.inkFaint)
                TextField("", text: $text, prompt: placeholder(tr("제목이나 메모로 찾기", "Search titles and notes", "タイトルやメモで検索", "按标题或备注查找"), tk))
                    .focused($focused)
                    .submitLabel(.search)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .onSubmit { query = trimmed }
                if !text.isEmpty {
                    Button { text = ""; query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(tk.inkFaint)
                    }
                    .buttonStyle(PressScale())
                    .accessibilityLabel(tr("지우기", "Clear", "クリア", "清除"))
                }
            }
            .padding(.leading, -2)
            .tlField()

            people.padding(.top, 10)

            ScrollView {
                results.padding(.top, 12).padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .padding([.horizontal, .top], 20)
        .presentationBackground { tk.glassBgStrong.background(.regularMaterial) }
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(24)
        .presentationDetents([.large])
        // 쓰는 게 목적인 화면이라 열자마자 키보드를 띄운다(CLAUDE.md 「키보드는 적는 동안에만」)
        .onAppear { focused = true }
        .task(id: text) {
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
            query = trimmed
        }
        .task(id: Key(query: query, ownerId: ownerId)) { await run() }
    }

    private var trimmed: String {
        String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
    }

    private func run() async {
        guard !query.isEmpty || ownerId != nil else {
            hits = []
            phase = .idle
            return
        }
        if phase == .ready && !hits.isEmpty { refreshing = true } else { phase = .loading }
        defer { refreshing = false }
        do {
            let result = try await store.search(query: query, ownerId: ownerId)
            guard !Task.isCancelled else { return }
            hits = result
            expanded = nil
            phase = .ready
        } catch {
            // 검색어를 더 쳐서 이 요청이 버려진 경우는 실패가 아니다
            guard !Task.isCancelled else { return }
            phase = .failed
        }
    }

    // MARK: 사람 필터 — 가로로 밀린다. 다시 누르면 풀린다

    private var people: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                chip(active: ownerId == nil, { ownerId = nil }) {
                    Text(tr("전체", "All", "すべて", "全部"))
                }
                // 내가 맨 앞, 나머지는 보드 멤버 순서 그대로(store.members가 이미 그 순서다)
                ForEach(store.members) { m in
                    chip(active: ownerId == m.userId, { ownerId = ownerId == m.userId ? nil : m.userId }) {
                        HStack(spacing: 6) {
                            AvatarView(member: m, size: 22)
                            Text(m.userId == store.userId ? tr("나", "Me", "自分", "我") : m.displayName).lineLimit(1)
                        }
                        .padding(.leading, -6)
                    }
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.horizontal, -20)
    }

    private func chip<Label: View>(active: Bool, _ action: @escaping () -> Void, @ViewBuilder label: () -> Label) -> some View {
        Button(action: action) {
            label()
                .font(.tl(14))
                .foregroundStyle(active ? tk.ink : tk.inkSecondary)
                .padding(.horizontal, 12)
                .frame(height: 36)
                // 고른 표시는 accent 테두리 + 옅은 판 — surface-alt만으로는 어두운 테마에서 안 보인다
                .background(active ? tk.accentSoft : tk.surface, in: Capsule())
                .overlay(Capsule().strokeBorder(active ? tk.accent : tk.hairline, lineWidth: 1))
        }
        .buttonStyle(PressScale(scale: 0.96))
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    // MARK: 결과

    @ViewBuilder private var results: some View {
        switch phase {
        case .idle:
            message(tr("끝낸 일까지 제목과 메모에서 찾아요. 사람만 고르면 그 사람이 최근에 한 일이 나와요.",
                       "Searches titles and notes, including finished to-dos. Pick just a person to see what they did recently.",
                       "完了したタスクも含めてタイトルとメモから探します。メンバーだけ選ぶと、その人が最近やったことが出ます。",
                       "会在标题和备注中查找，包括已完成的待办。只选一个人，就能看到他最近做过的事。"))
        case .failed:
            message(tr("검색하지 못했어요. 다시 시도해 주세요.", "Couldn't search. Please try again.", "検索できませんでした。もう一度お試しください。", "搜索失败，请重试。"))
        case .loading:
            // 스피너 대신 결과와 같은 모양의 스켈레톤(CLAUDE.md 「로딩 표시」)
            VStack(spacing: 8) {
                ForEach(0..<4, id: \.self) { _ in
                    RoundedRectangle(cornerRadius: 16, style: .continuous).fill(tk.surfaceAlt).frame(height: 60).skeletonPulse()
                }
            }
        case .ready:
            if hits.isEmpty {
                message(tr("찾는 할 일이 없어요", "No matching to-dos", "該当するタスクはありません", "没有找到相关待办"))
            } else {
                VStack(spacing: 8) {
                    ForEach(hits) { hit in row(hit) }
                    if hits.count >= Self.limit {
                        Text(tr("최근 \(Self.limit)개까지만 보여요. 검색어를 더 적어 보세요.", "Showing the latest \(Self.limit). Try a more specific search.", "最新の\(Self.limit)件まで表示しています。検索語を増やしてみてください。", "只显示最近 \(Self.limit) 项。试试更具体的关键词。"))
                            .font(.tl(12)).foregroundStyle(tk.inkFaint).multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity).padding(.top, 4)
                    }
                }
                .opacity(refreshing ? 0.6 : 1)
                .animation(reduce ? nil : Motion.quick, value: expanded)
            }
        }
    }

    private func message(_ text: String) -> some View {
        Text(text).font(.tlBodySm).foregroundStyle(tk.inkMuted).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity).padding(.vertical, 24).padding(.horizontal, 4)
    }

    private func name(_ id: String) -> String {
        store.member(id)?.displayName ?? tr("알 수 없음", "Unknown", "不明", "未知")
    }

    private func row(_ hit: TodoSearchHit) -> some View {
        let todo = hit.todo
        let done = todo.status == .done
        let open = expanded == todo.id
        let status: String = if done, let at = todo.completedAt {
            tr("완료 · \(Due.relative(Due.format(at)))", "Done · \(Due.relative(Due.format(at)))", "完了 · \(Due.relative(Due.format(at)))", "已完成 · \(Due.relative(Due.format(at)))")
        } else if let due = todo.dueDate {
            tr("마감 \(Due.label(due))", "Due \(Due.label(due))", "期限 \(Due.label(due))", "截止 \(Due.label(due))")
        } else {
            tr("남은 일", "Open", "未完了", "未完成")
        }
        return VStack(alignment: .leading, spacing: 0) {
            Button {
                expanded = open ? nil : todo.id
            } label: {
                HStack(alignment: .top, spacing: 10) {
                    CheckBox(checked: done, round: true).scaleEffect(0.9).padding(.top, 1)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(highlight(todo.title))
                            .font(.tl(15))
                            .foregroundStyle(done ? tk.inkMuted : tk.ink)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        Text("\(name(todo.ownerId)) · \(status)").font(.tl(12)).foregroundStyle(tk.inkFaint)
                        // 메모에서 걸린 경우 — 접혀 있어도 왜 나왔는지 보이게
                        if !open, let note = hit.matchedNote {
                            (Text(name(note.authorId) + " ").fontWeight(.medium) + Text(highlight(note.content)))
                                .font(.tl(13)).foregroundStyle(tk.inkSecondary)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                                .padding(.horizontal, 8).padding(.vertical, 4)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(tk.canvasSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                                .padding(.top, 2)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 12).padding(.vertical, 10)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(open ? .isSelected : [])

            if open {
                Rectangle().fill(tk.hairline).frame(height: 1)
                VStack(alignment: .leading, spacing: 8) {
                    if todo.noteList.isEmpty {
                        Text(tr("메모가 없어요", "No notes", "メモはありません", "没有备注")).font(.tl(13)).foregroundStyle(tk.inkFaint)
                    } else {
                        ForEach(todo.noteList) { n in
                            VStack(alignment: .leading, spacing: 1) {
                                Text("\(name(n.authorId)) · \(Due.relative(Due.format(n.createdAt)))").font(.tl(13)).foregroundStyle(tk.inkFaint)
                                Text(highlight(n.content)).font(.tl(13)).foregroundStyle(tk.inkSecondary)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .textSelection(.enabled)
                            }
                        }
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 10)
                .transition(.opacity)
            }
        }
        .background(tk.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(tk.hairline, lineWidth: 1))
    }

    /// 검색어와 같은 부분을 칠한다(대소문자 무시 — 서버의 ilike와 같은 기준)
    private func highlight(_ text: String) -> AttributedString {
        var out = AttributedString(text)
        guard !query.isEmpty else { return out }
        var from = out.startIndex
        while from < out.endIndex, let r = out[from...].range(of: query, options: .caseInsensitive) {
            out[r].backgroundColor = tk.accentSoft
            out[r].foregroundColor = tk.ink
            from = r.upperBound
        }
        return out
    }
}
