import SwiftUI
import TodoLightKit

/// 할 일 카드 — 웹 `app/(app)/board/TodoCard.tsx`와 같은 모양·순서.
///
/// 체크 · 제목 · X 세 칸은 위 패딩(8)을 맞춰 첫 줄 기준선이 겹친다. 그 패딩이 곧 터치 영역이다.
/// 펼친 순서는 메모 목록 → 메모 입력 → 동작 줄(마감 알약 · 편집 · 넘기기 · 같이하기).
struct TodoCardView: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    let store: BoardStore
    let todo: Todo
    let open: Bool
    let onToggleOpen: () -> Void
    let onCheck: () -> Void
    let onGive: () -> Void

    private var done: Bool { todo.status == .done }
    /// 남이 대신 끝냈는데 내가 아직 못 본 내 할 일 — 컬럼 맨 위에 고정돼 있고, 체크를 한 번 더 눌러 "봤다"를 남겨야 내려간다.
    /// 주인 본인 화면에서만이다 — 남들에게는 여느 완료 카드다(웹 TodoCard `awaitingAck`).
    private var awaitingAck: Bool { todo.ownerId == store.userId && todo.isAwaitingOwner }
    /// 대신 처리할 때 남긴 메모(필수다) — 무엇을 어떻게 했는지가 여기 있다
    private var handlerNote: TodoNote? {
        awaitingAck ? todo.noteList.last { $0.authorId == todo.handledBy } : nil
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if awaitingAck { awaitingLine }
            HStack(alignment: .top, spacing: 0) {
                Button(action: onCheck) {
                    CheckBox(checked: done, round: true, awaiting: awaitingAck)
                        .padding(.vertical, 8)
                        .padding(.trailing, 10)
                        .padding(.leading, 14)
                        .contentShape(Rectangle())
                }
                .buttonStyle(PressScale())
                // 카드 왼쪽 여백까지 누르는 자리로 쓴다 — 그림은 그대로, 폭만 30 → 44pt(웹 TodoCard와 같다)
                .padding(.leading, -14)
                .accessibilityLabel(awaitingAck
                    ? tr("확인했어요 — 아래로 내리기", "Got it — move down", "確認しました — 下へ移す", "知道了 — 移到下方")
                    : done ? tr("완료 취소", "Mark not done", "完了を取り消す", "取消完成") : tr("완료", "Mark done", "完了にする", "完成"))

                Button(action: onToggleOpen) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(todo.title)
                            .font(.tlBodySm)
                            .strikethrough(done, color: awaitingAck ? tk.inkSecondary : tk.inkFaint)
                            .foregroundStyle(awaitingAck ? tk.inkSecondary : done ? tk.inkFaint : tk.ink)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        if let handlerNote {
                            Text("“\(handlerNote.content)”")
                                .font(.tlCaption).foregroundStyle(tk.inkSecondary)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                        badges
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 8)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(open ? .isSelected : [])

                // 소프트 삭제라 확인 없이 지우고 실행취소를 준다
                if store.canManage(todo) {
                    Button { store.remove(todo) } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(tk.inkFaint)
                            .frame(width: 20, height: 20)
                            .padding(.vertical, 8)
                            .padding(.leading, 10)
                            .padding(.trailing, 14)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(PressScale())
                    .padding(.trailing, -14)
                    .accessibilityLabel(tr("지우기", "Delete", "削除", "删除"))
                }
            }

            if open {
                TodoCardOpenContent(store: store, todo: todo, done: done, onGive: onGive)
                    .transition(.opacity)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .glassCard(alt: done && !awaitingAck, lifted: !done || awaitingAck)
        .overlay {
            if awaitingAck {
                RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(tk.success.opacity(0.7), lineWidth: 2)
            }
        }
        .overlay { ViewingOutline(viewers: viewers) }
        .overlay(alignment: .topTrailing) { viewerAvatars.offset(x: 8, y: -8) }
        .animation(reduce ? nil : Motion.quick, value: done)
        .animation(reduce ? nil : Motion.quick, value: viewers.map(\.userId))
    }

    /// 확인 대기 머리줄 — 누가 끝냈는지 + 체크하면 내려간다는 안내
    private var awaitingLine: some View {
        let m = store.member(todo.handledBy)
        let name = m?.displayName ?? tr("누군가", "Someone", "誰か", "某人")
        let text = switch AppLang.current {
        case .ko: "\(name)\(BoardRules.subjectParticle(name)) 대신 끝냈어요"
        case .en: "\(name) finished this for you"
        case .ja: "\(name)さんが代わりに完了しました"
        case .zh: "\(name) 已代你完成"
        }
        return FlowLayout(spacing: 6) {
            HStack(spacing: 4) {
                AvatarView(member: m, size: 14)
                Text(text).font(.tl(12, .semibold)).foregroundStyle(tk.success)
            }
            Text(tr("체크하면 아래로 내려가요", "Check to move it down", "チェックすると下へ移ります", "勾选后移到下方"))
                .font(.tl(12)).foregroundStyle(tk.inkFaint)
        }
        .padding(.top, 6)
    }

    /// 지금 이 카드를 펼쳐 둔 다른 사람 — 노션처럼 테두리 + 아바타(내 신호는 PresenceStore가 이미 걸렀다)
    private var viewers: [MemberSummary] {
        (store.presence.viewers[todo.id] ?? []).compactMap { store.member($0.userId) }
    }

    @ViewBuilder private var viewerAvatars: some View {
        if !viewers.isEmpty {
            HStack(spacing: -8) {
                ForEach(viewers.prefix(3), id: \.userId) { m in
                    AvatarView(member: m, size: 20).overlay(Circle().strokeBorder(tk.surface, lineWidth: 2))
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(tr("\(viewers.map(\.displayName).joined(separator: ", "))님이 보는 중",
                                   "\(viewers.map(\.displayName).joined(separator: ", ")) viewing", "\(viewers.map(\.displayName).joined(separator: "、"))さんが閲覧中", "\(viewers.map(\.displayName).joined(separator: ", ")) 正在查看"))
        }
    }

    // MARK: 배지 줄

    @ViewBuilder private var badges: some View {
        let titleTypers = (store.presence.typers[todo.id] ?? []).filter { $0.field == .title }
        let hasAny = Due.showsBadge(todo.dueDate) || todo.isGivenByOther || todo.isRequestedByOther
            || (done && todo.isHandledByOther && !awaitingAck) || !todo.noteList.isEmpty || !todo.participants.isEmpty
            || !titleTypers.isEmpty
        if hasAny {
            FlowLayout(spacing: 6) {
                if !titleTypers.isEmpty { BadgeView(typingText(titleTypers)) }
                // 지난 마감은 띄우지 않는다(Due.showsBadge) — 끝낸 일도 마찬가지
                if let due = todo.dueDate, Due.showsBadge(due) {
                    BadgeView(Due.relative(due), tone: !done && Due.state(due) == .today ? .warning : .neutral)
                }
                // "이거 왜 내 목록에 있지"를 카드에서 바로 — 넘김이 부탁보다 우선(넘긴 사람에게 물어야 한다)
                if todo.isGivenByOther {
                    personBadge(todo.givenBy, suffix: "넘김", en: "Handed off by", ja: "さんから", zh: "转交")
                } else if todo.isRequestedByOther {
                    personBadge(todo.createdBy, suffix: "부탁", en: "Requested by", ja: "さんの依頼", zh: "委托")
                }
                if done, todo.isHandledByOther, !awaitingAck {
                    personBadge(todo.handledBy, suffix: "대신 처리", en: "Handled by", ja: "さんが代わりに対応", zh: "代为处理", tone: .success)
                }
                if !todo.noteList.isEmpty { BadgeView(tr("메모 \(todo.noteList.count)", "\(plural(todo.noteList.count, "note"))", "メモ \(todo.noteList.count)", "备注 \(todo.noteList.count)")) }
                if !todo.participants.isEmpty {
                    HStack(spacing: -6) {
                        ForEach(todo.participants, id: \.self) { id in
                            AvatarView(member: store.member(id), size: 16)
                                .overlay(Circle().strokeBorder(tk.surface, lineWidth: 1))
                        }
                    }
                }
            }
        }
    }

    /// 한국어는 받침에 따라 조사가 갈려 "최진형이 부탁"/"최진우가 부탁" — 영어는 어순부터 다르고,
    /// 일본어는 이름 뒤에 붙는다("田中さんの依頼"), 중국어는 이름 + 띄우고 동사("张三 委托") — 웹 `card.requestedBy` 등과 같은 문구
    private func personBadge(_ id: String?, suffix: String, en: String, ja: String, zh: String, tone: BadgeView<AvatarView>.Tone = .neutral) -> some View {
        let m = store.member(id)
        let name = m?.displayName ?? tr("누군가", "Someone", "誰か", "某人")
        let text = switch AppLang.current {
        case .ko: "\(name)\(BoardRules.subjectParticle(name)) \(suffix)"
        case .en: "\(en) \(name)"
        case .ja: "\(name)\(ja)"
        case .zh: "\(name) \(zh)"
        }
        return BadgeView(text: text, tone: tone) {
            AvatarView(member: m, size: 14)
        }
    }
}

/// 펼친 내용 — 이 안의 상태(편집 중·메모 초안)는 카드가 접히면 함께 사라진다.
private struct TodoCardOpenContent: View {
    @Environment(\.tokens) private var tk
    let store: BoardStore
    let todo: Todo
    let done: Bool
    let onGive: () -> Void

    @State private var note = ""
    @State private var editing = false
    @State private var draftTitle = ""
    /// 편집을 시작한 순간의 제목 — 지금 제목과 비교하면 그 사이 남이 고친 걸 내가 바꾼 것으로 오인한다
    @State private var editBase = ""
    @State private var dueOpen = false
    @FocusState private var titleFocused: Bool
    /// 고치는 중인 내 메모 — 한 번에 하나
    @State private var editingNoteId: String?
    @State private var noteDraft = ""
    @FocusState private var noteFocused: Bool

    private var canManage: Bool { store.canManage(todo) }
    private var isMine: Bool { todo.ownerId == store.userId }

    /// 입력 중 신호 — 이름은 받는 쪽이 조인하지 않고 그대로 띄운다(웹 페이로드와 같다)
    private func typed(_ field: PresenceStore.Field) {
        store.presence.typed(todo.id, field, displayName: store.member(store.userId)?.displayName ?? "")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Rectangle().fill(tk.hairline).frame(height: 1).padding(.top, 6)

            if editing {
                editForm
            } else {
                ForEach(todo.noteList) { n in noteRow(n) }
                let noteTypers = (store.presence.typers[todo.id] ?? []).filter { $0.field == .note }
                if !noteTypers.isEmpty {
                    Text(typingText(noteTypers)).font(.tlCaption).foregroundStyle(tk.inkFaint)
                }
                noteInput
                actions
            }
        }
        .padding(.bottom, 6)
    }

    @ViewBuilder private func noteRow(_ n: TodoNote) -> some View {
        // 아직 서버 id를 못 받은 메모(먼저 그린 것)는 고치기·지우기를 감춘다 — 곧 진짜 행으로 바뀐다
        let mine = n.authorId == store.userId && !n.isPending
        if editingNoteId == n.id {
            VStack(spacing: 6) {
                TextField("", text: $noteDraft)
                    .focused($noteFocused)
                    .submitLabel(.done)
                    .onSubmit { submitNoteEdit(n) }
                    .tlField(height: 36)
                HStack(spacing: 6) {
                    // 저장이 주 동작이다 — 남은 폭을 저장이 갖고, 취소는 글자만큼만(웹과 같다)
                    Button(tr("취소", "Cancel", "キャンセル", "取消")) { editingNoteId = nil }
                        .buttonStyle(TLButtonStyle(variant: .outline, size: .sm))
                    Button(tr("저장", "Save", "保存", "保存")) { submitNoteEdit(n) }
                        .buttonStyle(TLButtonStyle(size: .sm, fill: true))
                        .disabled(noteDraft.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .padding(.horizontal, 10).padding(.vertical, 8)
            .background(tk.canvasSoft, in: RoundedRectangle(cornerRadius: 8))
        } else {
            noteBody(n, mine: mine)
        }
    }

    /// 내 메모는 누르면 고치고 옆 X로 지운다. 남의 메모는 읽기만 — 누를 거리도 X도 없다.
    ///
    /// 메모 안의 URL·전화번호는 눌러서 바로 연다(웹 `Linkify`). 글 전체에 탭 제스처를 걸면 링크 탭까지
    /// 그 제스처가 먹으므로, **링크가 있는 내 메모는 탭을 링크에 양보하고 길게 눌러 고친다**(링크 없는 메모는 예전처럼 탭).
    private func noteBody(_ n: TodoNote, mine: Bool) -> some View {
        let linked = Linkify.hasLinks(n.content)
        let startEdit: @MainActor () -> Void = {
            noteDraft = n.content
            editingNoteId = n.id
            noteFocused = true
        }
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 6) {
                Text(Linkify.attributed(n.content, linkColor: tk.accent)).font(.tlCaption).foregroundStyle(tk.inkSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                    .onTapGesture {
                        guard mine, !linked else { return }
                        startEdit()
                    }
                    .contextMenu {
                        if mine {
                            Button(tr("메모 고치기", "Edit note", "メモを編集", "编辑备注"), systemImage: "pencil", action: startEdit)
                        }
                    }
                    .accessibilityAddTraits(mine && !linked ? .isButton : [])
                    .accessibilityHint(mine && !linked ? tr("눌러서 고치기", "Tap to edit", "タップして編集", "点击编辑") : "")
                    .accessibilityAction(named: tr("메모 고치기", "Edit note", "メモを編集", "编辑备注")) {
                        if mine { startEdit() }
                    }
                if mine {
                    Button { store.deleteNote(todo, noteId: n.id) } label: {
                        Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).foregroundStyle(tk.inkFaint)
                            .frame(width: 24, height: 24)
                    }
                    .buttonStyle(PressScale())
                    .accessibilityLabel(tr("메모 지우기", "Delete note", "メモを削除", "删除备注"))
                }
            }
            HStack(spacing: 6) {
                AvatarView(member: store.member(n.authorId), size: 16)
                Text("\(n.authorName ?? tr("알 수 없음", "Unknown", "不明", "未知")) · \(Due.relative(Due.format(n.createdAt))) \(n.createdAt.formatted(.dateTime.hour().minute().locale(AppLang.locale)))")
                    .font(.tl(11)).foregroundStyle(tk.inkFaint)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(tk.canvasSoft, in: RoundedRectangle(cornerRadius: 8))
    }

    private var noteInput: some View {
        let empty = note.trimmingCharacters(in: .whitespaces).isEmpty
        return HStack(spacing: 6) {
            TextField("", text: $note, prompt: placeholder(tr("메모 남기기", "Leave a note", "メモを残す", "留下备注"), tk))
                .onChange(of: note) { _, text in if !text.isEmpty { typed(.note) } }
                .submitLabel(.send)
                .onSubmit(sendNote)
                .tlField(height: 40)
            Button(action: sendNote) {
                Image(systemName: "arrow.right")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(tk.accentInk)
                    .frame(width: 40, height: 40)
                    .background(tk.accent, in: RoundedRectangle(cornerRadius: 12))
                    .opacity(empty ? 0.3 : 1)
            }
            .buttonStyle(PressScale())
            .disabled(empty)
            .accessibilityLabel(tr("메모 보내기", "Send note", "メモを送る", "发送备注"))
        }
    }

    @ViewBuilder private var actions: some View {
        let canGive = canManage && !done && store.members.count > 1
        let canJoin = !isMine && !done
        if canManage || canJoin {
            VStack(alignment: .leading, spacing: 6) {
                FlowLayout(spacing: 6) {
                    // 마감 알약이 맨 앞 — 지금 값을 보여 주는 것이 곧 고치는 버튼이고, 고르는 순간 저장된다
                    if canManage && !done {
                        DuePillView(value: todo.dueDate, onChange: { store.setDue(todo, $0) }, open: $dueOpen, height: 40)
                    }
                    if canManage {
                        Button(tr("편집", "Edit", "編集", "编辑"), action: startEditing).buttonStyle(TLButtonStyle(variant: .outline, size: .sm))
                    }
                    if canGive {
                        Button(tr("넘기기", "Hand off", "渡す", "转交"), action: onGive).buttonStyle(TLButtonStyle(variant: .outline, size: .sm))
                    }
                    if canJoin {
                        let joined = todo.participants.contains(store.userId)
                        Button(joined ? tr("그만하기", "Leave", "抜ける", "不做了") : tr("같이하기", "Join in", "一緒にやる", "一起做")) { store.setJoined(todo, !joined) }
                            .buttonStyle(TLButtonStyle(variant: .outline, size: .sm))
                    }
                }
                DuePillView(value: todo.dueDate, onChange: { store.setDue(todo, $0) }, open: $dueOpen).rail()
            }
        }
    }

    private var editForm: some View {
        VStack(spacing: 8) {
            TextField("", text: $draftTitle)
                .focused($titleFocused)
                .onChange(of: draftTitle) { _, text in if editing && text != editBase { typed(.title) } }
                .submitLabel(.done)
                .onSubmit(submitEdit)
                .tlField(height: 40)
            HStack(spacing: 6) {
                Button(tr("취소", "Cancel", "キャンセル", "取消")) { editing = false }.buttonStyle(TLButtonStyle(variant: .outline))
                Button(tr("저장", "Save", "保存", "保存"), action: submitEdit).buttonStyle(TLButtonStyle(fill: true))
                    .disabled(draftTitle.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
    }

    private func startEditing() {
        draftTitle = todo.title
        editBase = todo.title
        editing = true
        titleFocused = true
    }

    private func submitEdit() {
        editing = false
        guard draftTitle.trimmingCharacters(in: .whitespaces) != editBase else { return }
        store.rename(todo, to: draftTitle)
    }

    private func submitNoteEdit(_ n: TodoNote) {
        editingNoteId = nil
        guard noteDraft.trimmingCharacters(in: .whitespaces) != n.content else { return }
        store.editNote(todo, noteId: n.id, content: noteDraft)
    }

    private func sendNote() {
        let sent = note
        // 저장에 실패하면 적은 메모를 돌려준다. 그 사이 새로 적기 시작했으면 덮지 않는다
        store.addNote(todo, content: sent) { if note.isEmpty { note = sent } }
        note = ""
    }
}

/// 넘치면 다음 줄로 — 웹 `flex flex-wrap gap-1.5`
struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(proposal.width ?? .infinity, subviews)
        let height = rows.reduce(0) { $0 + $1.height } + spacing * CGFloat(max(rows.count - 1, 0))
        let width = rows.map(\.width).max() ?? 0
        return CGSize(width: proposal.width ?? width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(bounds.width, subviews) {
            var x = bounds.minX
            for i in row.items {
                let size = subviews[i].sizeThatFits(.unspecified)
                subviews[i].place(at: CGPoint(x: x, y: y + (row.height - size.height) / 2), proposal: .unspecified)
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private func arrange(_ maxWidth: CGFloat, _ subviews: Subviews) -> [(items: [Int], width: CGFloat, height: CGFloat)] {
        var rows: [(items: [Int], width: CGFloat, height: CGFloat)] = []
        var current: (items: [Int], width: CGFloat, height: CGFloat) = ([], 0, 0)
        for i in subviews.indices {
            let size = subviews[i].sizeThatFits(.unspecified)
            let needed = current.items.isEmpty ? size.width : current.width + spacing + size.width
            if needed > maxWidth, !current.items.isEmpty {
                rows.append(current)
                current = ([i], size.width, size.height)
            } else {
                current = (current.items + [i], needed, max(current.height, size.height))
            }
        }
        if !current.items.isEmpty { rows.append(current) }
        return rows
    }
}

/// "○○님이 입력 중..." — 웹 card.typingIndicator
func typingText(_ typers: [PresenceStore.Typer]) -> String {
    let names = typers.map(\.displayName).joined(separator: ", ")
    return tr("\(names)님이 입력 중…", "\(names) is typing…", "\(names)さんが入力中…", "\(names) 正在输入…")
}

/// 남이 보고 있는 카드의 테두리 — 먼저 들어온 한 사람의 색만 쓴다(여럿이면 색이 바뀌며 깜빡이는 것보다
/// 아바타를 겹쳐 인원수를 보이는 쪽이 덜 어지럽다). 1.6초 주기로 숨 쉬듯 옅어진다(웹과 같다).
private struct ViewingOutline: View {
    @Environment(\.accessibilityReduceMotion) private var reduce
    let viewers: [MemberSummary]
    @State private var dim = false

    var body: some View {
        if let first = viewers.first {
            RoundedRectangle(cornerRadius: 12)
                .strokeBorder(AvatarView.color(key: first.avatarColor, seed: first.userId).bg, lineWidth: 2)
                .opacity(dim ? 0.45 : 1)
                .allowsHitTesting(false)
                .onAppear {
                    guard !reduce else { return }
                    withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { dim = true }
                }
                // 이 뷰는 카드와 같이 살아 있어서, 다음에 누가 다시 볼 때 숨쉬기가 처음부터 돌게 되돌린다
                .onDisappear { dim = false }
        }
    }
}
